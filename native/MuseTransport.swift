import Foundation
import CoreBluetooth

var transportOutput: (([String:Any])->Void)?
func emit(_ object:[String:Any]) { transportOutput?(object) }

// Athena combines streams in length-prefixed frames. Each sensor block has its
// own sequence byte. Never scan for tags inside an unrecognized payload.
struct AthenaBlocks {
    static let sizes = [0x11:28, 0x12:28, 0x34:30, 0x35:40, 0x36:40, 0x47:36, 0x53:24, 0x98:20]
    // Athena can place a 20-byte 0x88 status between sensor blocks, even
    // though older firmware also sends variable-length terminal status.
    // Check only that exact boundary. Require a complete chain of known
    // blocks ending at the frame boundary, never scan inside unknown bytes.
    static func statusLength(_ bytes: [UInt8], _ pos: Int, _ end: Int) -> Int {
        let remaining = end - pos
        var next = pos + 20
        guard next < end else { return remaining }
        while next < end {
            guard next + 5 <= end, let size = sizes[Int(bytes[next])],
                  next + 5 + size <= end else { return remaining }
            next += 5 + size
        }
        return 20
    }
    // Keep enough non-signal metadata to distinguish a missing notification
    // from a valid packet whose unknown or truncated sub-block stopped parsing.
    struct Inspection {
        var blocks = [[Int]]()
        var counters = [Int]()
        var invalidLengths = 0
        var incompleteBlocks = 0
        var unknownTags = [Int]()
    }
    static func decode(_ data: Data) -> [[Int]] { inspect(data).blocks }
    static func inspect(_ data: Data) -> Inspection {
        let bytes = [UInt8](data)
        var base = 0, result = Inspection()
        while base < bytes.count {
            let end = base + Int(bytes[base])
            guard end >= base + 14, end <= bytes.count else {
                result.invalidLengths += 1
                break
            }
            result.counters.append(Int(bytes[base+1]))
            var pos = base + 9
            while pos < end {
                guard pos + 5 <= end else {
                    result.incompleteBlocks += 1
                    break
                }
                let tag = Int(bytes[pos]), seq = Int(bytes[pos+1])
                pos += 5
                guard let size = tag == 0x88 ? statusLength(bytes, pos, end) : sizes[tag] else {
                    result.unknownTags.append(tag)
                    break
                }
                guard size >= 2, pos + size <= end else {
                    result.incompleteBlocks += 1
                    break
                }
                if tag != 0x53 {
                    let n = tag == 0x88 || tag == 0x98 ? 2 : size
                    result.blocks.append([tag, seq] + bytes[pos..<(pos+n)].map { Int($0) })
                }
                pos += size
            }
            base = end
        }
        return result
    }
}

struct MuseDiscovery {
    var holdUntil = [UUID: Date]()
    var switchingFrom: UUID?
    func eligible(_ id: UUID, now: Date = Date()) -> Bool {
        id != switchingFrom && (holdUntil[id] ?? .distantPast) <= now
    }
    static func museName(_ name:String?, _ advertised:String?) -> String? {
        [advertised,name].compactMap { $0 }.first {
            $0.range(of:"^muse([ -]?s|[ -]?2)?([- _]|$)", options:[.caseInsensitive,.regularExpression]) != nil
        }
    }
}

final class Bridge: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
    var central: CBCentralManager!
    var device: CBPeripheral?
    var control: CBCharacteristic?
    var subscribed = Set<String>()
    var started = false
    var paused = false
    var lastData = Date()
    var multiplexed = false
    var legacyAvailable = false
    var requested = Set<String>()
    var epoch = 0
    var receivedEEG = false
    var discovery = MuseDiscovery()
    var lastScan = Date.distantPast
    var retryLegacy: UUID?
    var label = "Muse"
    let suffix = "-4C4D-454D-96BE-F03BAC821358"
    let names = ["273E0003":"TP9", "273E0004":"AF7", "273E0005":"AF8", "273E0006":"TP10"]
    var timer: Timer?
    override init() {
        super.init()
        central = CBCentralManager(delegate: self, queue: nil, options: [CBCentralManagerOptionShowPowerAlertKey: false])
        timer = Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in
            guard let s = self, !s.paused else { return }
            guard let d = s.device else {
                if Date().timeIntervalSince(s.lastScan) > 8 { s.scan() }
                return
            }
            let idle = Date().timeIntervalSince(s.lastData)
            if idle > 15 {
                emit(["type":"status","state":"reconnecting","message":"EEG stream stopped; reconnecting."])
                s.abandon(d)
            } else if s.started && (!s.multiplexed || s.receivedEEG) {
                // A stalled Athena can resume without dropping the BLE link.
                s.command(s.multiplexed && idle > 4 ? "dc001" : "k")
            }
        }
    }
    func disconnect() {
        paused = true; retryLegacy = nil
        discovery = MuseDiscovery()
        central.stopScan()
        if let d = device { central.cancelPeripheralConnection(d) }
        reset()
        emit(["type":"status","state":"disconnected","message":"Headset disconnected. Click to connect Bluetooth when ready."])
    }
    func switchHeadset() {
        let old = device?.identifier
        disconnect()
        discovery.switchingFrom = old
        paused = false; scan()
    }
    private func abandon(_ peripheral: CBPeripheral) {
        discovery.holdUntil[peripheral.identifier] = Date().addingTimeInterval(4)
        central.cancelPeripheralConnection(peripheral)
        reset()
    }
    func reconnect() { discovery.switchingFrom = nil; paused = false; scan() }
    func scan() {
        guard !paused, device == nil, central.state == .poweredOn else { return }
        if central.isScanning { central.stopScan() }
        lastScan = Date()
        // A different Muse may already be connected to macOS and no longer advertising.
        let service = CBUUID(string:"FE8D")
        for known in central.retrieveConnectedPeripherals(withServices:[service]) {
            guard discovery.eligible(known.identifier), known.state == .connected,
                  let name = MuseDiscovery.museName(known.name,nil) else { continue }
            connect(known, name: name)
            return
        }
        emit(["type":"status","state":"scanning","message":"Waiting for Muse 2 or Muse S. Turn on your headset; close other apps connected to it."])
        central.scanForPeripherals(withServices: [service], options:nil)
        let scanStarted = lastScan
        DispatchQueue.main.asyncAfter(deadline:.now()+2) { [weak self] in
            guard let s=self, !s.paused, s.device == nil, s.lastScan == scanStarted,
                  s.central.state == .poweredOn else { return }
            // Some advertisements omit the service. Only consider named Muse
            // devices, then verify FE8D and its characteristics on connection.
            s.central.stopScan()
            s.central.scanForPeripherals(withServices:nil, options:nil)
        }
    }
    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        if central.state != .poweredOn { reset() }
        if central.state == .poweredOn { scan() }
        else if central.state == .unknown || central.state == .resetting { emit(["type":"status","state":"starting","message":"Initializing Bluetooth. Please wait…"]) }
        else if central.state == .unauthorized { emit(["type":"status","state":"authorization_unavailable","message":"Allow Bandstand in System Settings → Privacy & Security → Bluetooth."]) }
        else { emit(["type":"status","state":"bluetooth_unavailable","message":"Bluetooth is off or unavailable. Turn Bluetooth on in System Settings."]) }
    }
    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String:Any], rssi RSSI:NSNumber) {
        guard !paused, device == nil, discovery.eligible(peripheral.identifier),
              advertisementData[CBAdvertisementDataIsConnectable] as? Bool != false,
              let name = MuseDiscovery.museName(peripheral.name,advertisementData[CBAdvertisementDataLocalNameKey] as? String) else { return }
        connect(peripheral, name: name)
    }
    private func connect(_ peripheral: CBPeripheral, name: String) {
        label = name; device = peripheral; lastData = Date(); central.stopScan(); peripheral.delegate = self
        emit(["type":"status","state":"connecting","message":"Connecting to \(name)","device":name])
        central.connect(peripheral, options:nil)
    }
    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        guard !paused, peripheral === device else { central.cancelPeripheralConnection(peripheral); return }
        started = false; subscribed.removeAll(); lastData = Date()
        peripheral.discoverServices([CBUUID(string:"FE8D")])
    }
    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        if peripheral === device { discovery.holdUntil[peripheral.identifier] = Date().addingTimeInterval(4); reset() }
    }
    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        if peripheral === device {
            if !receivedEEG && retryLegacy != peripheral.identifier {
                discovery.holdUntil[peripheral.identifier] = Date().addingTimeInterval(4)
            }
            reset()
        }
    }
    func reset() {
        epoch += 1; device?.delegate = nil; device = nil; control = nil
        started = false; multiplexed = false; receivedEEG = false; legacyAvailable = false
        requested.removeAll(); subscribed.removeAll(); scan()
    }
    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard !paused, peripheral === device else { return }
        guard error == nil, let service = peripheral.services?.first(where: { $0.uuid == CBUUID(string:"FE8D") }) else { abandon(peripheral); return }
        peripheral.discoverCharacteristics(nil, for:service)
    }
    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard !paused, peripheral === device else { return }
        guard error == nil, let chars = service.characteristics else { abandon(peripheral); return }
        func has(_ key: String) -> Bool { chars.contains { $0.uuid.uuidString == key + suffix } }
        guard let ctl = chars.first(where: { $0.uuid.uuidString == "273E0001" + suffix }) else { abandon(peripheral); return }
        control = ctl
        legacyAvailable = names.keys.allSatisfy(has)
        multiplexed = has("273E0013") && !(retryLegacy == peripheral.identifier && legacyAvailable)
        retryLegacy = nil
        if multiplexed {
            requested = ["273E0013"]
            if has("273E0014") { requested.insert("273E0014") }
            if ctl.properties.contains(.notify) || ctl.properties.contains(.indicate) { requested.insert("273E0001") }
        } else {
            guard legacyAvailable else { abandon(peripheral); return }
            requested = Set(names.keys)
            command("h"); command("p21")
        }
        for c in chars {
            let key = String(c.uuid.uuidString.prefix(8))
            if requested.contains(key) || (!multiplexed && ["273E0009","273E000A","273E000B"].contains(key)) {
                peripheral.setNotifyValue(true, for:c)
            }
        }
    }
    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        guard !paused, peripheral === device else { return }
        let key = String(characteristic.uuid.uuidString.prefix(8))
        guard requested.contains(key) else { return }
        if error != nil || !characteristic.isNotifying { abandon(peripheral); return }
        if characteristic.isNotifying { subscribed.insert(key) }
        guard subscribed == requested, !started, control != nil else { return }
        started = true
        let model = multiplexed ? "Muse S Athena" : (label.lowercased().hasPrefix("muses") ? "Muse S" : "Muse 2")
        emit(["type":"status","state":"connected","message":"Starting " + model + "…","device":label,"model":model,"athena":multiplexed])
        if !multiplexed { command("d"); return }
        // Asynchronous writes give firmware time to apply each preset. Invalidate
        // the entire sequence on disconnect so an old command cannot reach a new device.
        let ticket = epoch
        let writes: [(Double,String)] = [(0,"v6"),(0.2,"s"),(0.4,"h"),(0.6,"p1041"),(0.8,"s"),
            (1.0,"dc001"),(1.06,"dc001"),(1.4,"s"),
            (5,"h"),(5.2,"p21"),(5.4,"dc001"),(5.7,"h"),(5.9,"p1034"),(6.1,"dc001"),(6.2,"dc001")]
        for (delay, text) in writes {
            DispatchQueue.main.asyncAfter(deadline:.now()+delay) { [weak self] in
                guard let s=self, !s.paused, s.epoch == ticket, s.multiplexed,
                      delay < 5 || !s.receivedEEG else { return }
                s.command(text)
            }
        }
        DispatchQueue.main.asyncAfter(deadline:.now()+11) { [weak self] in
            guard let s=self, s.epoch == ticket, !s.receivedEEG, s.legacyAvailable, let d=s.device else { return }
            s.retryLegacy = d.identifier
            s.central.cancelPeripheralConnection(d)
        }
    }
    func command(_ text:String) {
        guard let d=device, let c=control else { return }
        let bytes=Array((text+"\n").utf8)
        d.writeValue(Data([UInt8(bytes.count)]+bytes), for:c, type:c.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse)
    }
    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard !paused, peripheral === device, error == nil, let data=characteristic.value else { return }
        let id=characteristic.uuid.uuidString.uppercased()
        if multiplexed {
            guard id == "273E0013"+suffix || id == "273E0014"+suffix else { return }
            let report = AthenaBlocks.inspect(data)
            let blocks = report.blocks
            if blocks.contains(where: { $0[0] == 0x11 || $0[0] == 0x12 }) {
                lastData = Date(); receivedEEG = true; discovery.switchingFrom = nil
            }
            emit(["type":"athena","blocks":blocks,"received":Date().timeIntervalSince1970,
                  "counters":report.counters,"invalid":report.invalidLengths,
                  "incomplete":report.incompleteBlocks,"unknown":report.unknownTags])
            return
        }
        // Muse telemetry: second big-endian uint16 is percentage * 512 (muse-lsl).
        if id.hasPrefix("273E000B") {
            guard error == nil, data.count >= 10 else { return }
            let b=[UInt8](data), percent=Double(Int(b[2])*256+Int(b[3]))/512
            if percent <= 100 { emit(["type":"battery","percent":percent]) }
            return
        }
        guard error == nil, data.count == 20 else { return }
        if id.hasPrefix("273E0009") || id.hasPrefix("273E000A") {
            let gyro=id.hasPrefix("273E0009"), bytes=[UInt8](data)
            let scale=gyro ? 0.0074768 : 0.0000610352
            var samples=[[Double]]()
            for j in 0..<3 {
                var row=[Double]()
                for axis in 0..<3 { let i=2+(j*3+axis)*2
                    row.append(Double(Int16(bitPattern:UInt16(bytes[i]) << 8 | UInt16(bytes[i+1])))*scale)
                }
                samples.append(row)
            }
            emit(["type":"motion","sensor":gyro ? "gyro" : "acc","received":Date().timeIntervalSince1970,"values":samples])
            return
        }
        guard let prefix=names.keys.first(where:{id.hasPrefix($0)}), let name=names[prefix] else { return }
        lastData=Date(); receivedEEG = true; discovery.switchingFrom = nil
        let b=[UInt8](data); let counter=Int(b[0])*256+Int(b[1])
        var values=[Double]()
        for i in stride(from:2, to:20, by:3) {
            values.append((Double(Int(b[i])*16 + Int(b[i+1]>>4))-2048)*0.48828125)
            values.append((Double(Int(b[i+1]&15)*256 + Int(b[i+2]))-2048)*0.48828125)
        }
        emit(["type":"packet","channel":name,"counter":counter,"received":Date().timeIntervalSince1970,"values":values])
    }
}
