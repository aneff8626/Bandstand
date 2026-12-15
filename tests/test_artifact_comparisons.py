import unittest
import numpy as np
from analysis import FS
from developer_capture import cue_plan
from artifact_explorer import analyze_artifact
from artifact_time_frequency import trial_power,pack_ersp

class ArtifactComparisons(unittest.TestCase):
 def fixture(self):
  cues=cue_plan('jaw',104,'identification-v4')
  r=dict(id='compare',action='jaw',started=100,action_onset=104,ends=cues[-1]['onset']+cues[-1]['duration'],cues=cues,displayed_cues=[dict(index=c['index'],displayed_at=c['onset']) for c in cues])
  t=100+np.arange(round((r['ends']-100)*FS))/FS
  wave=np.sin(2*np.pi*20*t)
  for c in cues:
   if c['active']:wave[(t>=c['onset'])&(t<c['onset']+c['duration'])]*=3
  return r,t,np.tile(wave[:,None],(1,4))
 def test_quiet_segment_is_distinct_and_not_pseudoreplicated(self):
  r,t,x=self.fixture();d=analyze_artifact(r,t,x)
  q=d['quiet_waveform'][0]
  self.assertEqual(q['n'],1);self.assertIsNone(q['ci95'])
  np.testing.assert_allclose(q['mean'],x[:2*FS,0]-x[:FS//2,0].mean())
  self.assertGreater(d['waveform'][0]['n'],1)
  r['started']=101 # only one second of initial quiet: don't invent a full epoch
  self.assertEqual(analyze_artifact(r,t,x)['quiet_waveform'][0]['n'],0)
 def test_return_tf_is_aligned_to_actual_return_with_own_baseline(self):
  r,t,x=self.fixture();d=analyze_artifact(r,t,x)
  returns=[c for c in r['cues'] if not c['active']]
  centers=np.asarray(d['ersp_times'])
  expected=pack_ersp([trial_power(t,x[:,0],c['onset'],centers=centers) for c in returns],centers=centers)
  self.assertEqual(d['return_ersp'][0],expected)
  self.assertNotEqual(d['return_ersp'][0]['db'],d['ersp'][0]['db'])
  self.assertEqual(d['examples'][0]['return_offset'],returns[0]['onset']-r['cues'][0]['onset'])
 def test_unobserved_return_excluded_from_average_but_inspectable_in_trial(self):
  r,t,x=self.fixture();r['displayed_cues']=[v for v in r['displayed_cues'] if r['cues'][v['index']]['active']]
  d=analyze_artifact(r,t,x);self.assertEqual(d['return_ersp'][0]['n'],0)
  self.assertTrue(any(e['return_ersp'][0]['db'] is not None for e in d['examples']))
  self.assertTrue(all(not e['return_verified'] for e in d['examples']))
if __name__=='__main__':unittest.main()
