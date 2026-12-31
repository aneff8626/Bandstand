import json
import unittest
import numpy as np

from athena import physiology
from athena_optics import OpticalMonitor, hemoglobin


class HemoglobinTests(unittest.TestCase):
    def setUp(self):
        self.times = t = np.arange(2688)/64
        self.raw = np.full((len(t),16),80000.)
        self.raw[:,8:10] += 500*np.sin(t*6)[:,None]
        self.raw[:,12:14] += 500*np.cos(t*6)[:,None]
        self.raw[:,10:12] = self.raw[:,8:10]
        self.raw[:,14:16] = self.raw[:,12:14]
        self.monitor = OpticalMonitor()

    def view(self,stage='tissue',width=16,motion=(),n=2688,limit=None):
        x = self.raw
        if width==8:
            x=x[:,[10,11,14,15,8,9,12,13]]
        elif width==4:
            x=x[:,[8,9,12,13]]
        rows=np.column_stack([self.times,x])[:n].tolist()
        out=self.monitor.read(rows,n/64,motion,stage,limit)
        json.dumps(out,allow_nan=False)
        return out['sides']

    def test_relative_path_length_units(self):
        x = np.array([[5.,-3.],[0.,0.],[-5.,15.]])
        absorbance = x @ np.array([[390.,1058.],[1102.2,691.32]])/1e6
        np.testing.assert_allclose(hemoglobin(60000*10**-absorbance,60000),x,atol=1e-10)

    def test_hold_baseline_motion_and_correct_common_signal(self):
        self.assertIn('Baseline',self.view(n=1200)[0]['message'])
        for width in (16,8):
            left,right=self.view('cortical',width)
            self.assertLess(np.max(np.abs([r[2:] for r in left['samples']])),1e-8)
            self.raw[-320:,10] *= .995
            left,right=self.view('cortical',width,motion=[41.9])
            self.assertFalse(left['samples'][-1][1])
            self.assertGreater(abs(left['samples'][-1][2]),.1)
            self.assertLess(abs(right['samples'][-1][2]),1e-8)
            for _,_,o,r,total in left['samples']:
                self.assertAlmostEqual(o+r,total)
            self.raw[-320:,10] /= .995

    def test_no_invented_detector(self):
        self.assertIn('samples',self.view('tissue',4)[0])
        self.assertIn('required',self.view('activation',4)[0]['message'])
        self.raw[:,8]=0
        self.assertIn('samples',self.view('tissue')[0])
        left,right=self.view('cortical')
        self.assertIn('message',left)
        self.assertIn('samples',right)
        self.raw[:,10]=1048575
        self.assertIn('message',self.view('tissue')[0])

    def test_spectrum_and_model_lag(self):
        self.assertEqual(len(self.view(limit=3)[0]['power']['values'][0]),25)
        earlier=self.view('activation',n=64*35)[0]['samples'][-1]
        self.assertAlmostEqual(earlier[0],35-6-.1328125)
        self.raw[64*35:,10] *= .997
        after=self.view('activation')[0]['samples']
        self.assertEqual(earlier,next(r for r in after if r[0]==earlier[0]))
        self.assertGreater(abs(after[-1][2]),.01)


    def test_single_event_clears_and_history_is_retained(self):
        for stage,duration in [('cortical',1.25),('activation',17)]:
            left,_=self.view(stage,motion=[23])
            flags=[t for t,quiet,v,*_ in left['samples'] if not quiet]
            self.assertTrue(flags)
            self.assertLessEqual(len(flags)/4,duration)
            self.assertTrue(left['samples'][-1][1])
            self.assertTrue(all(row[2] is not None for row in left['samples']))


class BreathingTests(unittest.TestCase):
    def test_three_modulations_and_abstention(self):
        t=np.arange(2688)/64
        for rate in (9,12,15,18,24):
            b=np.sin(2*np.pi*rate*t/60)
            for mode in ('all','am','dc','fm','none'):
                x=50*np.sin(2*np.pi*1.25*t+(mode in ('all','fm'))*.5*b)
                x=4000+x*(1+(mode in ('all','am'))*.25*b)+(mode in ('all','dc'))*12*b
                r=physiology(np.column_stack([t,x]).tolist(),42)
                if mode=='none':
                    self.assertIsNone(r['breaths'])
                else:
                    self.assertEqual(rate,r['breaths'])
                    self.assertTrue(r['breath_wave'])
                    if mode=='all':
                        self.assertFalse(r['breath_weak'])


class PreviewTests(unittest.TestCase):
    def setUp(self):
        from athena import SyntheticOptics
        from athena_optics import PreviewOpticalMonitor
        self.monitor = PreviewOpticalMonitor
        sim = SyntheticOptics()
        sim.advance(42.)
        self.data = np.array(sim.optics)
        self.data[:, 0] -= self.data[0, 0]

    def read(self, data, moves=(), stage='activation', monitor=None):
        out = (monitor or self.monitor()).read(data.tolist(), data[-1,0], moves, stage)
        json.dumps(out, allow_nan=False)
        return out['sides']

    def test_gyro_alone_and_repeated_polls(self):
        clean = self.read(self.data)
        monitor = self.monitor()
        motion = list(np.arange(0,42,.1))
        self.assertEqual(self.read(self.data, motion, monitor=monitor), clean)
        self.assertEqual(self.read(self.data, motion, monitor=monitor), clean)
        self.assertEqual(clean[0]['corrected'], [])

    def test_baseline_survives_expiry_gap_and_stage_change(self):
        data = np.vstack([self.data, self.data.copy()])
        data[2688:,0] += 42
        data[640:3000,11] = 0
        data = np.delete(data, 325, axis=0)
        monitor = self.monitor()
        counts = []
        for stop in [9, 18, 27, 42, 45, 48, 51, 54, 56, 60]:
            rows = data[(data[:,0]<stop)&(data[:,0]>=stop-42)]
            left, right = self.read(rows, stage='cortical', monitor=monitor)
            self.read(rows, stage='activation', monitor=monitor)
            if stop==45:
                self.assertIn('paused',left['message'])
                self.assertIn('samples',right)
            counts.append(int(left['message'].split()[1]) if 'message' in left else 20)
        self.assertEqual(counts, sorted(counts))
        self.assertGreaterEqual(counts[4], 9)
        self.assertEqual(counts[-1], 20)

    def test_spikes_steps_and_isolation(self):
        clean, right = self.read(self.data)
        target = np.array([r[2] for r in clean['samples']])
        for duration, factor in [(1,1.3), (7,1.08), (None,1.06)]:
            rows = self.data.copy()
            rows[2223:2223+duration if duration else None,11] *= factor
            before = rows.copy()
            out, other = self.read(rows, [rows[2223,0]])
            self.assertEqual(other,right)
            np.testing.assert_array_equal(rows,before)
            self.assertTrue(out['corrected'])
            self.assertTrue(all(q for t,q,v in out['samples']))
            self.assertLess(np.max(np.abs(target-[r[2] for r in out['samples']])), .02)

    def test_censor_and_reseat(self):
        for mode in ('packet','saturated','long','reseated'):
            rows = self.data.copy()
            if mode=='packet':
                rows = np.delete(rows,2223,axis=0)
            if mode=='saturated':
                rows[2223,11] = 1048575
            if mode=='long':
                rows[2223:,11] = 0
            if mode=='reseated':
                rows[2223:,11] *= 1.3
            out, right = self.read(rows)
            self.assertTrue(all(q for t,q,v in right['samples']))
            if mode=='reseated':
                self.assertIn('New baseline',out['message'])
            elif mode=='long':
                self.assertIsNone(out['samples'][-1][2])
            else:
                self.assertTrue(out['corrected'])
                self.assertTrue(all(q for t,q,v in out['samples']))

    def test_masked_filter_matches_direct_refit(self):
        from athena_optics import _INVERSE, _PRECISION, _masked_inverse
        gram = np.linalg.inv(_PRECISION)
        for missing in [(12,), (10,25,62), (51,52,53)]:
            kept = np.delete(np.arange(64),missing)
            refit = np.linalg.solve(gram[np.ix_(kept,kept)], (gram@_INVERSE)[kept])
            weights = _masked_inverse(missing)
            np.testing.assert_allclose(weights[kept], refit, atol=1e-12)
            np.testing.assert_array_equal(weights[list(missing)],0)
        self.assertIsNone(_masked_inverse((58,59,60)))

    def test_disjoint_buffers_keep_partial_baseline(self):
        monitor = self.monitor()
        left, _ = self.read(self.data[:640], monitor=monitor)
        self.assertIn('9 / 20',left['message'])
        left, _ = self.read(self.data[832:1536], stage='cortical', monitor=monitor)
        self.assertIn('samples',left)
        self.assertIn(None,[row[2] for row in left['samples']])
