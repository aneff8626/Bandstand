import unittest
from types import SimpleNamespace
from unittest.mock import Mock
import numpy as np
from athena import AthenaStream


def block(tag, seq, bits, values):
    packed=sum(int(v) << (bits*i) for i,v in enumerate(values))
    return [tag,seq,*packed.to_bytes(len(values)*bits//8, 'little')]


class AthenaTests(unittest.TestCase):
    def setUp(self):
        self.engine=SimpleNamespace(assembler=SimpleNamespace(missing=0),ingest=Mock(),
            ingest_motion=Mock(),ingest_battery=Mock())
        self.stream=AthenaStream()

    def send(self,*blocks,at=100):
        self.stream.feed(self.engine,dict(received=at,blocks=blocks))

    def test_four_channels_and_wrap(self):
        raw=[0,8192,8193,16383]*4
        self.send(block(17,255,14,raw),block(17,0,14,raw))
        t,x=self.engine.ingest.call_args.args
        np.testing.assert_allclose(t,100+np.arange(-7,1)/256)
        np.testing.assert_allclose(x, (np.array(raw*2).reshape(8,4)-8192)*1450/16383)
        self.send(block(17,0,14,raw),at=100.001)
        self.engine.ingest.assert_called_once()
        self.send(block(17,2,14,raw),at=100+8/256)
        self.assertEqual(self.engine.assembler.missing,4)
        self.assertAlmostEqual(self.engine.ingest.call_args.args[0][0],100+5/256)

    def test_aux_omitted_and_bad_length_ignored(self):
        self.send([17,1,0],block(18,1,14,[8192]*4+[0]*4+[8193]*4+[0]*4))
        t,x=self.engine.ingest.call_args.args
        np.testing.assert_allclose(x,[[0]*4,[1450/16383]*4])
        self.assertEqual(len(t),2)

    def test_optics_layouts_stale_and_reset(self):
        for tag,n,w in [(52,3,4),(53,2,8),(54,1,16)]:
            values=[0,1,2**19,2**20-1]*(w*n//4)
            self.send(block(tag,10,20,values))
            self.assertEqual(self.stream.summary(100)['channels'],w)
            self.assertEqual(len(self.stream.optics),n)
            self.assertEqual(self.stream.view(100)[0][1:],values[:w])
            self.assertFalse(self.stream.view(102))
        self.engine.ingest.assert_not_called()

    def test_optical_gap_keeps_monitor_until_layout_changes(self):
        self.send(block(0x36,0,20,[80000]*16))
        monitor = self.stream.monitor = object()
        self.send(block(0x36,1,20,[80010]*16),at=103)
        self.assertIs(self.stream.monitor,monitor)
        self.send(block(0x35,2,20,[80010]*16),at=104)
        self.assertIsNone(self.stream.monitor)

    def test_motion_and_soc(self):
        self.send([0x47,1,*([255,255]*18)],[0x88,2,0,100])
        self.assertEqual(self.engine.ingest_motion.call_count,2)
        self.assertEqual(self.engine.ingest_motion.call_args.args[0]['sensor'],'gyro')
        self.engine.ingest_battery.assert_called_once_with({'percent':50})


class PhysiologyTests(unittest.TestCase):
    def setUp(self):
        from athena import physiology
        self.analyze = physiology
        t = np.arange(64*42)/64
        pulse = 45*np.sin(2*np.pi*1.2*t)*(1+.3*np.cos(2*np.pi*.25*t))
        self.rows = np.column_stack([t,0*t,4000+pulse,0*t+1048575]).tolist()

    def test_optical_pulse_and_envelope(self):
        data=self.analyze(self.rows,42)
        self.assertEqual((data['pulse'],data['breaths'],data['channel']),(72,15,2))
        self.assertEqual(len(data['trace']),640)
        self.assertNotIn('spo2',data)
        short=self.analyze(self.rows[:800],12.5)
        self.assertEqual(short['pulse'],72)
        self.assertIsNone(short['breaths'])

    def test_no_stale_or_movement_estimates(self):
        for data in [self.analyze(self.rows,45),self.analyze(self.rows,42,True),
                     self.analyze(self.rows[:-210]+self.rows[-180:],42),
                     self.analyze([],42),self.analyze(self.rows[:560],9)]:
            self.assertIsNone(data['pulse'])
            self.assertIsNone(data['breaths'])
            self.assertEqual(data['trace'],[])

    def test_noisy_or_flat(self):
        rng=np.random.default_rng(23)
        for x in (np.ones(2688),rng.normal(size=2688)):
            data=self.analyze(np.column_stack([np.arange(2688)/64,8000+50*x]).tolist(),42)
            self.assertIsNone(data['pulse'])

class OpticalDisplayTests(unittest.TestCase):
    def test_full_rate_incremental_updates(self):
        stream=AthenaStream()
        for i in range(128):
            stream.optics.append([i/64]+[i]*16)
        rows=stream.view(2)
        self.assertEqual(len(rows),128)
        self.assertEqual(stream.view(2,rows[64][0]),rows[65:])
        self.assertEqual(stream.view(2,rows[-1][0]),[])
        self.assertFalse(stream.view(4))

class PacketDiagnosticsTests(unittest.TestCase):
    def test_wrap_gap_malformed_and_late_counter(self):
        stream=AthenaStream()
        engine=SimpleNamespace(assembler=SimpleNamespace(),ingest=Mock(),ingest_battery=Mock())
        def send(frame,seq,t,**extra):
            blocks=[block(18,seq,14,[8192]*16)] if seq is not None else []
            stream.feed(engine,dict(received=t,counters=[frame],blocks=blocks,**extra))
        send(255,255,1)
        send(0,0,1+2/256)
        send(1,None,1.01,incomplete=1,unknown=[0x99])
        stream.feed(engine,dict(received=1.012,blocks=[[0x98,0,0,12]]))
        send(3,2,1+6/256)
        send(4,2,1.03)
        send(5,3,1+8/256)
        d=stream.summary(1.04)['diagnostics']
        self.assertEqual(d,dict(frame_jumps=1,malformed=1,unknown=1,last_unknown='0x99',
                                gaps=1,skipped=1,near_status=1,near_parse=1))
        self.assertEqual(engine.assembler.missing,2)
        self.assertEqual(engine.ingest.call_count,4)

class ClockRecoveryTests(unittest.TestCase):
    def test_future_lead_recovers_instead_of_persisting(self):
        from athena import SampleClock
        for hz,count in [(256,2),(256,4),(64,1)]:
            clock=SampleClock(hz)
            clock.advance(0,count,102.7)
            ends=[]
            for i in range(1,5*hz//count):
                arrival=100+i*count/hz
                t=clock.advance(i%256,count,arrival)
                if t is not None:
                    self.assertLessEqual(t-arrival,clock.MAX_LEAD)
                    ends.append(t)
            self.assertTrue(ends)
            self.assertGreater(ends[0]-102.7,count/hz)
            self.assertAlmostEqual(ends[-1],arrival,places=5)
            self.assertTrue(np.all(np.diff(ends)>0))
            self.assertEqual(clock.clock_skips*count,clock.missing)

    def test_ble_burst_cannot_push_clock_ahead_and_resume_is_gapped(self):
        from athena import SampleClock
        clock=SampleClock(256)
        times=[]
        for i in range(512):
            arrival=100+max(0,(i-128)*2/256)
            end=clock.advance(i%256,2,arrival)
            if end is None:continue
            self.assertLessEqual(end-arrival,.25)
            times.extend((end-1/256,end))
        self.assertTrue(np.all(np.diff(times)>0))
        self.assertTrue(np.any(np.diff(times)>1.75/256))
        self.assertGreater(clock.clock_skips,0)
        self.assertAlmostEqual(times[-1],arrival,places=5)

    def test_normal_batches_and_receive_jitter_preserve_samples(self):
        from athena import SampleClock
        clock=SampleClock(256)
        for i in range(2048):
            t=clock.advance(i%256,2,100+2*i/256+.025*np.sin(i/10))
            self.assertIsNotNone(t)
            self.assertLess(abs(t-(100+2*i/256)),.01)
        self.assertEqual(clock.missing,0)


class OpticalSpectrumTests(unittest.TestCase):
    def test_psd_frequency_integral_and_bad_channels(self):
        from athena import optical_spectrum
        t = np.arange(2048)/64
        level = 1e5 * 10**(-.002*np.sin(2*np.pi*1.25*t))
        rows = np.column_stack([t,level,t*0,t*0+1000,t*0+1048575]).tolist()
        out = optical_spectrum(rows,32)
        self.assertEqual(out['count'], [1,0,0,0])
        self.assertEqual(out['hz'],1/8)
        self.assertEqual(out['power'][1:], [None]*3)
        self.assertEqual(np.argmax(out['power'][0])*out['hz'], 1.25)
        self.assertAlmostEqual(sum(out['power'][0])*out['hz'], .002**2/2, places=10)
        self.assertIsNone(optical_spectrum(rows,34))
        self.assertIsNone(optical_spectrum(rows[:240]+rows[-240:],32))
        self.assertTrue(optical_spectrum(rows[:640]+rows[-640:],32,seconds=30)['gap'])
        with self.assertRaises(ValueError):
            optical_spectrum(rows,32,33)

    def test_ambient_cannot_supply_pulse(self):
        from athena import physiology
        t = np.arange(800)/64
        x = np.full((len(t),16),4000.)
        x[:,4:8] += 50*np.sin(2*np.pi*1.2*t[:,None])
        rows = np.column_stack([t,x]).tolist()
        self.assertTrue(physiology(rows,12.5,preferred=5)['bad'])
        x[:,0] = x[:,8] = x[:,4]
        rows = np.column_stack([t,x]).tolist()
        data = physiology(rows,12.5,preferred=9,include_trace=False)
        self.assertEqual(data['channel'],9)
        self.assertEqual(data['trace'],[])
        self.assertTrue(physiology(rows,12.5,moving=True)['bad'])

class LiveMonitorTests(unittest.TestCase):
    def test_motion_history_is_time_based(self):
        from engine import Engine
        from types import SimpleNamespace
        from collections import deque
        from unittest.mock import Mock
        for hz in (52,104):
            rows=deque(maxlen=4096)
            target=SimpleNamespace(developer=Mock(),source='live',motion_samples={'gyro':rows})
            for i in range(0,35*hz,3):
                Engine.ingest_motion(target,dict(sensor='gyro',received=i/hz,values=[[1,2,3]]*3))
            self.assertAlmostEqual(rows[-1][0]-rows[0][0],31,delta=.06)

    def test_conflicting_detector_rhythms(self):
        from athena import physiology
        t=np.arange(64*42)/64
        def signal(f):
            return 4000+45*np.sin(2*np.pi*1.2*t)*(1+.3*np.cos(2*np.pi*f*t))
        for rate,expected in [(.20,12),(.35,None)]:
            rows=np.column_stack([t,signal(.20),signal(rate),signal(.20),signal(rate)])
            result=physiology(rows.tolist(),42)
            self.assertEqual(result['pulse'],72)
            self.assertEqual(result['breaths'],expected)

class MotionTimingTests(unittest.TestCase):
    def test_signed_axes_scale_burst_and_missing_block(self):
        import struct
        from engine import Engine
        from collections import deque
        target=SimpleNamespace(developer=Mock(),source='live',motion_samples={'gyro':deque(),'acc':deque()})
        target.ingest_motion=lambda message:Engine.ingest_motion(target,message)
        stream=AthenaStream()
        def frame(seq):
            data=[16384,-8192,0,-2000,1000,0]+[0,0,-16384,0,0,0]*2
            return [0x47,seq,*struct.pack('<18h',*data)]
        stream.feed(target,dict(received=100,blocks=[frame(255),frame(0)]))
        acc=target.motion_samples['acc']
        gyro=target.motion_samples['gyro']
        np.testing.assert_allclose([t for t,_ in acc],100+np.arange(-5,1)/52)
        np.testing.assert_allclose([t for t,_ in gyro],[t for t,_ in acc])
        np.testing.assert_allclose(acc[0][1],[1,-.5,0],atol=1e-6)
        np.testing.assert_allclose(acc[1][1],[0,0,-1],atol=1e-6)
        np.testing.assert_allclose(gyro[0][1],[14.9536,-7.4768,0])
        np.testing.assert_allclose(stream.motion_times,[100-5/52,100-2/52])
        stream.feed(target,dict(received=100.01,blocks=[frame(0)]))
        self.assertEqual(len(acc),6)
        stream.feed(target,dict(received=100+6/52,blocks=[frame(2)]))
        self.assertAlmostEqual(acc[6][0]-acc[5][0],4/52)

    def test_measured_rate_drift_and_bluetooth_jitter(self):
        from athena import MotionClock
        for rate in (51.3,52,52.88):
            clock=MotionClock()
            times=[]
            for i in range(1000):
                arrival=100+i*3/rate+(i%4)*.006
                end=clock.advance(i%256,3,arrival)
                self.assertLess(abs(end-arrival),.05)
                times.extend([end-2/52,end-1/52,end])
            self.assertTrue(np.all((np.diff(times)>.017)&(np.diff(times)<.022)))
            self.assertEqual(clock.missing,0)
