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
