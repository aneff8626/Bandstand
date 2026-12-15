import unittest,tempfile
import numpy as np
from test_artifact_results import ArtifactResults
from artifact_time_frequency import trial_power,pack_ersp,TIMES
from artifact_explorer import explore_artifact
from analysis import FS

class CueTimeline(unittest.TestCase):
 def test_sequence_average_contains_return_deflection(self):
  with tempfile.TemporaryDirectory() as root:
   c,r,data=ArtifactResults().fixture(root)
   times=np.asarray(data['timeline_times']);wave=data['timeline_waveform'][1]
   self.assertGreater(times[-1],3);self.assertGreater(wave['n'],0)
   self.assertAlmostEqual(wave['mean'][np.argmin(abs(times-.5))],80,delta=2)
   self.assertAlmostEqual(wave['mean'][np.argmin(abs(times-2.5))],0,delta=2)
   for alignment in ['ersp','return_ersp']:
    self.assertEqual(len(data[alignment][0]['db'][0]),len(data['ersp_times']))
   self.assertLessEqual(data['ersp_times'][0],-2);self.assertGreaterEqual(data['ersp_times'][-1],2)
   quick=explore_artifact(c.root,r['id'],stage='waveform');self.assertEqual(quick['timeline_waveform'],data['timeline_waveform'])
 def test_extended_ersp_keeps_original_baseline_and_overlap_values(self):
  t=np.arange(8*FS)/FS;x=3*np.sin(2*np.pi*10*t)+2*np.sin(2*np.pi*21*t);x[t>=4]*=2
  extended=np.arange(-48,57)/16
  short=trial_power(t,x,4);long=trial_power(t,x,4,centers=extended)
  indices=np.searchsorted(extended,TIMES)
  np.testing.assert_allclose(long[:,indices],short,equal_nan=True)
  a=pack_ersp([short]);b=pack_ersp([long],centers=extended)
  np.testing.assert_allclose(np.asarray(b['db'],float)[:,indices],np.asarray(a['db'],float),equal_nan=True)
if __name__=='__main__':unittest.main()
