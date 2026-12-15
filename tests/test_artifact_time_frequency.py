import unittest
import numpy as np
try:
 from scipy.signal import periodogram
except ImportError:periodogram=None
from analysis import FS
from artifact_time_frequency import trial_power,pack_ersp,TIMES,FREQUENCIES
from developer_capture import cue_plan

class ArtifactTimeFrequency(unittest.TestCase):
 def signal(self):
  t=np.arange(-2*FS,4*FS)/FS
  return t,8*np.sin(2*np.pi*20*t)
 def test_density_matches_scipy_and_doubling_is_six_db(self):
  t,x=self.signal();x[t>=0]*=2
  p=trial_power(t,x,0)
  if periodogram is not None:
   f,P=periodogram(x[(t>=.25)&(t<.75)],fs=FS,window='hann',detrend='constant',scaling='density')
   np.testing.assert_allclose(p[:,np.argmin(abs(TIMES-.5))],P[1:51],atol=1e-10)
  r=pack_ersp([p]);fi=np.argmin(abs(FREQUENCIES-20));ti=np.argmin(abs(TIMES-.5))
  self.assertAlmostEqual(r['db'][fi][ti],10*np.log10(4),places=8)
  self.assertAlmostEqual(r['db'][fi][0],0,places=8)
 def test_summary_averages_power_not_voltage(self):
  t,x=self.signal();x[t>=0]*=2
  a,b=trial_power(t,x,0),trial_power(t,-x,0)
  out=pack_ersp([a,b]);self.assertEqual(out['n'],2)
  self.assertAlmostEqual(out['db'][9][20],10*np.log10(4),places=8)
 def test_bad_baseline_abstains_and_later_gap_is_blank(self):
  t,x=self.signal();keep=~((t>-.6)&(t<-.5))
  self.assertIsNone(pack_ersp([trial_power(t[keep],x[keep],0)])['db'])
  keep=~((t>.5)&(t<.6));out=pack_ersp([trial_power(t[keep],x[keep],0)])
  self.assertEqual(out['n'],1);self.assertIsNone(out['db'][9][np.argmin(abs(TIMES-.5))])
  self.assertIsNotNone(out['db'][9][0])
  self.assertIsNone(pack_ersp([trial_power(t,x,0,False)])['db'])
 def test_counting_numbers_and_legacy_unchanged(self):
  new=cue_plan('talking',100,'grouped-v3');old=cue_plan('talking',100,True)
  self.assertEqual([c['label'] for c in new if c['active']],[str(n) for n in range(1,11)])
  self.assertTrue(all(c['transition'] for c in new if c['active']))
  self.assertEqual(old[0]['label'],'Count aloud')
if __name__=='__main__':unittest.main()
