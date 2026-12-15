import unittest, tempfile, time
from unittest.mock import patch
from test_artifact_results import ArtifactResults
from artifact_explorer import explore_artifact, _artifact_inputs

class ProgressiveResults(unittest.TestCase):
 def test_stages_skip_heavy_work_and_preserve_answers(self):
  with tempfile.TemporaryDirectory() as root:
   c,r,full=ArtifactResults().fixture(root)
   with patch('artifact_explorer.trial_power',side_effect=AssertionError('Unexpected ERSP')),patch('numpy.fft.rfft',side_effect=AssertionError('Unexpected FFT')):
    wave=explore_artifact(c.root,r['id'],stage='waveform')
   self.assertEqual(wave['waveform'],full['waveform']);self.assertEqual(wave['return_waveform'],full['return_waveform'])
   self.assertEqual(wave['ersp'],[]);self.assertIsNone(wave['spectra'][0]['action']['psd'])
   with patch('artifact_explorer.trial_power',side_effect=AssertionError('Unexpected ERSP')):
    power=explore_artifact(c.root,r['id'],stage='power')
   self.assertEqual(power['spectra'],full['spectra']);self.assertEqual(power['ersp'],[])
   for a,b in zip(wave['examples'],full['examples']):self.assertEqual(a['values'],b['values'])
   timings={}
   for stage in ['waveform','power','full']:
    start=time.perf_counter();explore_artifact(c.root,r['id'],stage=stage);timings[stage]=round(time.perf_counter()-start,3)
   print('Five-trial stage seconds:',timings)
 def test_filter_stages_match_full_and_preserve_flags(self):
  with tempfile.TemporaryDirectory() as root:
   c,r,raw=ArtifactResults().fixture(root)
   kwargs=dict(filters=dict(highpass=1,lowpass=45,notch=True))
   wave=explore_artifact(c.root,r['id'],stage='waveform',**kwargs)
   full=explore_artifact(c.root,r['id'],**kwargs)
   self.assertEqual(wave['waveform'],full['waveform']);self.assertEqual(wave['detection'],raw['detection'])
   self.assertNotEqual(wave['waveform'],raw['waveform'])
 def test_filter_cache_reused_and_invalidated(self):
  with tempfile.TemporaryDirectory() as root:
   c,r,_=ArtifactResults().fixture(root)
   from artifact_display import filter_recording
   import json
   _artifact_inputs.cache_clear()
   with patch('artifact_explorer.filter_recording',wraps=filter_recording) as apply:
    for stage in ['waveform','power','full']:explore_artifact(c.root,r['id'],stage=stage,filters={'lowpass':45})
    self.assertEqual(apply.call_count,1)
    path=c.root/(r['id']+'.json');record=json.loads(path.read_text());record['participant']={'subject_id':'changed'};path.write_text(json.dumps(record))
    changed=explore_artifact(c.root,r['id'],stage='waveform',filters={'lowpass':45})
    self.assertEqual(apply.call_count,2);self.assertEqual(changed['participant']['subject_id'],'changed')
 def test_unknown_stage_rejected(self):
  with self.assertRaisesRegex(ValueError,'analysis stage'):explore_artifact('/tmp','anything',stage='other')
if __name__=='__main__':unittest.main()
