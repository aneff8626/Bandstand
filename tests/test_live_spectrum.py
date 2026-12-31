import unittest
import numpy as np
from live_spectrum import rolling_spectra

class SpectrumTests(unittest.TestCase):
    def test_sine_power_and_peak(self):
        t=np.arange(256*8)/256
        x=np.tile((10*np.sin(2*np.pi*10*t))[:,None],(1,4))
        result=rolling_spectra(t,x)['8']
        ch=result['channels'][0]
        self.assertEqual(result['frequencies'][np.argmax(ch['psd'])],10)
        self.assertAlmostEqual(ch['bands'][2],50,places=2)
        self.assertEqual(ch['segments'],7)
    def test_channel_gaps_do_not_remove_others(self):
        t=np.arange(256*4)/256;x=np.ones((len(t),4));x[:,0]=np.nan
        result=rolling_spectra(t,x)['4']['channels']
        self.assertIsNone(result[0]);self.assertIsNotNone(result[1])
    def test_insufficient_and_timestamp_gap(self):
        self.assertEqual(rolling_spectra([0],[[1]*4]),{})
        t=np.arange(512)/256;t[256:]+=1
        self.assertTrue(all(c is None for c in rolling_spectra(t,np.ones((512,4)))['4']['channels']))
    def test_high_frequency_retained_without_changing_band_integrals(self):
        t=np.arange(256*4)/256
        x=(10*np.sin(2*np.pi*33*t)+6*np.sin(2*np.pi*75*t))[:,None]
        result=rolling_spectra(t,x)['4'];f=np.array(result['frequencies']);p=np.array(result['channels'][0]['psd'])
        self.assertEqual(f[-1],128)
        self.assertAlmostEqual(p[(f>=32)&(f<=34)].sum()*.5,50,places=5)
        self.assertAlmostEqual(p[(f>=74)&(f<=76)].sum()*.5,18,places=5)
        self.assertAlmostEqual(result['channels'][0]['bands'][5],50,places=5)

    def test_nyquist_power_is_not_doubled(self):
        t=np.arange(256*4)/256;x=(10*(-1.)**np.arange(len(t)))[:,None]
        result=rolling_spectra(t,x)['4'];p=np.array(result['channels'][0]['psd'])
        self.assertEqual(result['frequencies'][-1],128)
        self.assertAlmostEqual(p.sum()*.5,100,places=6)
    def test_unnotched_monitor_preserves_line_noise(self):
        from live_spectrum import monitor_spectra
        from analysis import Filters
        t=np.arange(256*30)/256;x=(10*np.sin(2*np.pi*60*t)+4*np.sin(2*np.pi*120*t))[:,None]
        x=np.repeat(x,4,axis=1);filtered=Filters(notch_only=True).process(x)
        entry=monitor_spectra(t,filtered,x)['8'];f=np.array(entry['frequencies']);raw=np.array(entry['raw_channels'][0]['psd']);notched=np.array(entry['channels'][0]['psd'])
        self.assertAlmostEqual(raw[(f>=59)&(f<=61)].sum()*.5,50,places=5)
        self.assertLess(notched[f==60][0],raw[f==60][0]*.01)
        self.assertAlmostEqual(raw[(f>=119)&(f<=121)].sum()*.5,8,places=5)

class ArtifactPreviewTests(unittest.TestCase):
    def test_live_artifact_preview_is_per_channel_and_never_bridges_gaps(self):
        from live_spectrum import monitor_spectra
        t=np.arange(8*256)/256
        x=np.tile((10*np.sin(2*np.pi*10*t))[:,None],(1,4))
        x[::256,1]=np.nan
        x[:,2]=np.nan
        x[::512,3]=np.nan
        data=monitor_spectra(t,x,x)['8']
        self.assertFalse(monitor_spectra(t[:128],x[:128],x[:128])['8']['channels'][0]['gap'])
        for key in ('channels','raw_channels'):
            a,b,c,d=data[key]
            self.assertFalse(a['gap'])
            self.assertTrue(b['gap'])
            self.assertIsNone(c)
            self.assertEqual([v['segment_seconds'] for v in (a,b,d)],[2,.5,1])
            for v in a,b,d:
                self.assertEqual(data['frequencies'][np.argmax(v['psd'])],10)
                self.assertAlmostEqual(sum(v['psd'])*.5,50,places=2)
        # An offset between disjoint constant stretches must never become power.
        x=np.ones_like(x)
        x[256:]=500
        t[256:]+=2/256
        y=monitor_spectra(t[:512],x[:512],x[:512])['4']['channels'][0]
        self.assertEqual(y['segments'],2)
        self.assertEqual(sum(y['psd']),0)
        self.assertTrue(y['gap'])

class MonitorMaskTests(unittest.TestCase):
    def setUp(self):
        self.t = np.arange(8*256)/256
        self.x = np.tile((10*np.sin(2*np.pi*10*self.t))[:, None], (1,4))
        self.names = ['TP9','AF7','AF8','TP10']

    def preview(self, *regions):
        from live_spectrum import monitor_spectra
        return monitor_spectra(self.t,self.x,self.x,regions=regions,channel_names=self.names)

    def test_blink_does_not_pollute_psd_or_suppress_other_electrodes(self):
        self.x[:,1] += 220*np.exp(-((self.t-4)/.06)**2)
        before = self.x.copy()
        blink = dict(onset=3.8,offset=4.2,channels=['AF7'])
        full = self.preview()['8']
        masked = self.preview(blink,blink)['8']
        for key in ('channels','raw_channels'):
            self.assertGreater(full[key][1]['bands'][0],400)
            ch=masked[key][1]
            self.assertAlmostEqual(ch['bands'][2],50,places=5)
            self.assertLess(ch['bands'][0],.001)
            self.assertFalse(ch['gap'] or ch['preview_only'])
            self.assertAlmostEqual(ch['excluded_seconds'],.4,places=2)
            self.assertEqual(ch['segments'],4)
            for i in (0,2,3):
                self.assertEqual(masked[key][i],full[key][i])
        np.testing.assert_array_equal(before,self.x)

    def test_no_splice_and_preview_only_if_insufficient(self):
        self.x[:1024,1]=300
        self.x[1024:,1]=-200
        ch = self.preview(dict(onset=3.8,offset=4.2,channels=['AF7']))['8']['channels'][1]
        self.assertEqual(sum(ch['psd']),0)
        data=self.preview(dict(onset=6.8,offset=8,channels=['AF7']),
                          dict(onset=6,offset=8,channels=['AF8']),
                          dict(onset=0,offset=8,channels=['TP10'],mains_only=True))
        a,b,c,d=data['2']['channels']
        self.assertEqual(b['segment_seconds'],.5)
        self.assertFalse(b['preview_only'])
        self.assertTrue(c['preview_only'])
        self.assertFalse(data['8']['channels'][2]['preview_only'])
        self.assertEqual(d['excluded_seconds'],0)
        self.assertEqual(a,d)

class MotionSpectrumTests(unittest.TestCase):
    def test_distinct_axes_power_and_nyquist(self):
        from live_spectrum import motion_spectra
        t=np.arange(8*52)/52
        v=np.array([2*np.sin(2*np.pi*4*t),1+np.cos(2*np.pi*9*t),.5*(-1.)**np.arange(t.size)]).T
        sample=list(zip(t,v))
        out=motion_spectra(dict(acc=sample,gyro=sample),8)
        for key in ('gyro','acc'):
            s=out[key]
            self.assertEqual(s['segments'],7)
            p=np.array(s['power'])
            self.assertEqual(list(p.argmax(1)*s['hz']),[4,9,26])
            np.testing.assert_allclose(p.sum(1)*s['hz'],[2,.5,.25],rtol=1e-10)

    def test_age_cadence_and_packet_breaks(self):
        from live_spectrum import motion_spectra
        t=np.arange(8*52)/52
        x=np.ones((len(t),3))
        x[:208]=300
        self.assertFalse(motion_spectra({'acc':list(zip(t,x))},10))
        self.assertFalse(motion_spectra({'acc':list(zip(t/2,x))},4))
        t[208:]+=.25
        rows=list(zip(t,x))
        out=motion_spectra({'gyro':rows,'acc':rows[-90:]},8.25)
        self.assertNotIn('acc',out)
        self.assertEqual(np.max(out['gyro']['power']),0)
        self.assertLess(out['gyro']['segments'],7)

    def test_recent_window_excludes_older_frequency_burst(self):
        from live_spectrum import WINDOWS, motion_spectra
        t=np.arange(32*52)/52
        for seconds in WINDOWS:
            x=np.zeros((len(t),3))
            x[:-seconds*52,0]=np.sin(t[:-seconds*52]*8*np.pi)
            rows=list(zip(t,x))
            psd=motion_spectra({'acc':rows},32,seconds)['acc']
            self.assertEqual(psd['segments'],seconds-1)
            self.assertEqual(np.max(psd['power']),0.)
            if seconds<30:
                longer=motion_spectra({'acc':rows},32,30)['acc']
                self.assertGreater(np.max(longer['power']),0.)

    def test_two_second_motion_window_uses_measured_rate(self):
        from live_spectrum import motion_spectra
        for hz in (51.3,52,52.88):
            t=np.arange(1600)/hz
            x=np.column_stack([np.sin(2*np.pi*4*t),np.cos(2*np.pi*9*t),t*0+1.])
            rows=list(zip(t,x))
            for seconds in (2,8,30):
                p=motion_spectra({'gyro':rows},t[-1],seconds)['gyro']
                np.testing.assert_allclose(np.argmax(p['power'],axis=1)*p['hz'],[4,9,0],atol=.1)
                np.testing.assert_allclose(np.sum(p['power'],axis=1)*p['hz'],[.5,.5,0],atol=.002)
