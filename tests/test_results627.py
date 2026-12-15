import base64,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from test_artifact_results import ArtifactResults
from artifact_results import artifact_result,_analysis
from artifact_explorer import explore_artifact
from saved_writing import saved_writing

def decode(v):
 if isinstance(v,dict):
  if '$f32' in v:return np.frombuffer(base64.b64decode(v['$f32']),dtype='<f4').tolist()
  return {k:decode(x) for k,x in v.items()}
 if isinstance(v,list):return [decode(x) for x in v]
 return v

class ResultTransportTests(unittest.TestCase):
 def test_incremental_plots_preserve_statistics_and_single_trial(self):
  with tempfile.TemporaryDirectory() as root:
   c,r,_=ArtifactResults().fixture(root)
   raw=explore_artifact(c.root,r['id'])
   parts={s:decode(artifact_result(c.root,dict(id=r['id'],stage=s,compact=True))) for s in ('waveform','power','full')}
   key='timeline_waveform' if raw['has_return'] else 'waveform'
   np.testing.assert_allclose(parts['waveform'][key][0]['mean'],raw[key][0]['mean'],rtol=1e-6,atol=1e-6)
   np.testing.assert_allclose(parts['power']['spectra'][0]['action']['ci95'],raw['spectra'][0]['action']['ci95'],rtol=1e-6,atol=1e-6)
   self.assertNotIn('waveform',parts['power']);self.assertNotIn('spectra',parts['full'])
   self.assertNotIn('values',parts['waveform']['examples'][1])
   trial=decode(artifact_result(c.root,dict(id=r['id'],stage='trial',trial_index=1,compact=True)))
   self.assertNotIn('analysis_stage',trial)
   np.testing.assert_allclose(trial['examples'][1]['values'],raw['examples'][1]['values'],rtol=1e-6,atol=1e-6)
   np.testing.assert_allclose(np.asarray(trial['examples'][1]['ersp'][0]['db'],float),np.asarray(raw['examples'][1]['ersp'][0]['db'],float),rtol=1e-6,atol=1e-5,equal_nan=True)
   with patch('artifact_results.explore_artifact',side_effect=AssertionError('Recomputed')):
    artifact_result(c.root,dict(id=r['id'],stage='power',compact=True))
 def test_writing_session_is_static_and_does_not_use_future_test(self):
  with tempfile.TemporaryDirectory() as root:
   p=Path(root);d=p/'test-123';d.mkdir();(d/'session.json').write_text(json.dumps(dict(id=d.name,started=1,ended=20)))
   (d/'trials.jsonl').write_text(json.dumps({'accepted':{'context':True}})+'\n')
   (p/'evaluation_history.jsonl').write_text('\n'.join(json.dumps(dict(evaluated_at=t,report={'accuracy':v})) for t,v in [(10,.3),(30,.9)]))
   result=saved_writing(p,d.name);self.assertEqual(result['history']['words'],1);self.assertEqual(result['decoder']['accuracy'],.3)
   with self.assertRaises(ValueError):saved_writing(p,'../private')
