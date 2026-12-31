import Foundation

// swiftc native/MuseTransport.swift tests/athena_frames.swift -o <test executable>
@main struct FrameTests {
    static func frame(_ seq: Int, _ blocks: [(UInt8,Int,Int)]) -> [UInt8] {
        var data=[UInt8](repeating:0,count:9)
        data[1]=UInt8(truncatingIfNeeded:seq)
        for (tag,id,bytes) in blocks {
            data += [tag,UInt8(truncatingIfNeeded:id),0,0,0]
            data += [UInt8](repeating:0x12,count:bytes)
        }
        data[0]=UInt8(data.count)
        return data
    }
    static func main() {
        let old = UUID(), next = UUID(), now = Date()
        var scan = MuseDiscovery()
        scan.switchingFrom = old
        precondition(!scan.eligible(old) && scan.eligible(next))
        scan.holdUntil[next] = now.addingTimeInterval(4)
        precondition(!scan.eligible(next,now:now) && scan.eligible(next,now:now.addingTimeInterval(5)))
        precondition(MuseDiscovery.museName("Muse-FFFF","MuseS-1234") == "MuseS-1234")
        precondition(MuseDiscovery.museName("Muse-1234",nil) != nil)
        precondition(MuseDiscovery.museName("Museum",nil) == nil)
        let a=frame(255,[(0x12,255,28),(0x36,13,40)])
        let b=frame(0,[(0x98,1,20),(0x12,0,28),(0x53,0,24),(0x12,1,28)])
        let c=frame(1,[(0x12,2,28),(0x88,0,180)])
        let r=AthenaBlocks.inspect(Data(a+b+c))
        precondition(r.counters==[255,0,1] && r.blocks.map{$0[0]}==[18,54,152,18,18,18,136])
        precondition(r.invalidLengths==0 && r.incompleteBlocks==0 && r.unknownTags.isEmpty)
        for n in 1..<a.count {
            let cut=AthenaBlocks.inspect(Data(a.prefix(n)))
            precondition(cut.blocks.isEmpty && cut.invalidLengths==1)
        }
        // A 3.1.29 Athena sent 20-byte status payloads before one or two EEG
        // blocks. Exercise an optical continuation as a separate fixture too.
        let status=frame(231,[(0x88,66,20),(0x12,24,28),(0x12,25,28)])
        let mixed=frame(25,[(0x12,151,28),(0x88,67,20),(0x12,152,28)])
        let light=frame(26,[(0x88,68,20),(0x36,12,40),(0x12,153,28)])
        let opaque=frame(27,[(0x88,69,65)])
        let result=AthenaBlocks.inspect(Data(status+mixed+light+opaque))
        precondition(result.blocks.filter{$0[0]==18}.map{$0[1]}==[24,25,151,152,153])
        precondition(result.blocks.filter{$0[0]==54}.count==1)
        precondition(result.blocks.filter{$0[0]==136}.allSatisfy{$0.count==4})
        precondition(result.blocks.count==10 && result.unknownTags.isEmpty)
        let corrupt=frame(2,[(0x12,3,27)])
        let unknown=frame(3,[(0x99,0,64)])
        let broken=AthenaBlocks.inspect(Data(corrupt+unknown+b))
        precondition(broken.unknownTags==[0x99] && broken.incompleteBlocks==1 && broken.blocks.count==3)
        var n=0
        for i in 0..<1280 {
            // One-second status block, two-second EEG counter wrap, 20 s total.
            var blocks:[(UInt8,Int,Int)]=[(0x12,2*i,28),(0x36,i,40),(0x12,2*i+1,28)]
            if i%64==0 { blocks.insert((0x88,i/64,20),at:1) }
            let result=AthenaBlocks.inspect(Data(frame(i,blocks)))
            for block in result.blocks where block[0]==0x12 {
                precondition(block[1]==n%256);n+=1
            }
        }
        precondition(n==2560)
        print("Passed 5,120 EEG samples, 1,280 optical blocks, status, wraps, malformed and unknown tags")
    }
}
