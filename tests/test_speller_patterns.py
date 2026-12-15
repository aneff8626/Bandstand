import unittest
import numpy as np
from speller_patterns import examples,calibrate,fit,decode,FAMILIES


class PatternTests(unittest.TestCase):
    def test_background_fit_persists_and_does_not_block_ingestion(self):
        import tempfile,threading,time
        from pathlib import Path
        from types import SimpleNamespace
        from unittest.mock import patch,Mock
        from speller_patterns import request
        ready=threading.Event();release=threading.Event()
        model={'TP9':(np.zeros(16),np.ones(16),np.ones(16),0.)}
        report={'family':'temporal','quality':{'total':4}}
        def train(rows):
            ready.set();release.wait(5);return model,report
        engine=SimpleNamespace(lock=threading.RLock(),session={'id':'test','protocol':'speller'},
            trials=[{'speller':{'group':g,'phase':'calibration'}} for g in range(4) for _ in range(60)],
            events=[],save_metadata=Mock())
        with tempfile.TemporaryDirectory() as folder,patch('private_storage.DATA_ROOT',Path(folder)),patch('speller_patterns.examples',return_value=[]),patch('speller_patterns.calibrate',side_effect=train):
            (Path(folder)/'test').mkdir()
            self.assertTrue(request(engine)['busy']);self.assertTrue(ready.wait(2))
            self.assertTrue(engine.lock.acquire(timeout=.1));engine.lock.release()
            self.assertTrue(request(engine)['busy'])
            release.set()
            deadline=time.monotonic()+5
            while engine.speller_pattern_job['busy'] and time.monotonic()<deadline:time.sleep(.01)
            self.assertFalse(engine.speller_pattern_job['busy'])
            self.assertNotIn('error',engine.speller_pattern_job)
            self.assertEqual(request(engine)['report'],report)
            engine.save_metadata.assert_called_once()
            self.assertTrue((Path(folder)/'test/speller-pattern-model.npz').is_file())

    def rows(self):
        rng=np.random.default_rng(90);rows=[]
        for group,target in enumerate([0,7,14,21,28,35,4,31]):
            for repeat in range(5):
                for line in range(12):
                    attended=line in (target//6,6+target%6)
                    voltage=rng.normal(0,.2,16)+np.array([0]*4+[3]*8+[0]*4)*attended
                    power=rng.normal(size=3)
                    rows.append(dict(group=group,line=line,target=target,phase='calibration',features={'TP9':{'temporal':voltage,'spectral':power,'combined':np.r_[voltage,power]}}))
        return rows

    def test_nested_model_recovers_known_signal(self):
        model,result=calibrate(self.rows())
        self.assertEqual(result['quality']['correct'],8)
        self.assertGreater(result['quality']['auc'],.99)
        self.assertEqual(list(model),['TP9'])
        self.assertEqual(len(result['evidence']['TP9']),8)
        self.assertEqual(result['evidence']['AF7'],[])

    def test_spelling_target_does_not_affect_prediction_and_missing_rows_abstain(self):
        rows=self.rows();model=fit(rows,'combined');test=[dict(r,target=None,phase='spelling') for r in rows if r['group']==3]
        self.assertEqual(decode(test,model,'combined')['index'],21)
        self.assertEqual(decode([dict(r,target=1) for r in test],model,'combined')['index'],21)
        self.assertIsNone(decode([r for r in test if r['line']!=2],model,'combined')['symbol'])

    def test_features_preserve_channel_qc_and_remove_dc_from_power(self):
        times=np.arange(-51,206)/256;wave=4*np.sin(2*np.pi*10*times)
        trial=dict(index=0,times=times.tolist(),channel_trials={'TP9':dict(accepted=True,wave=wave.tolist()),'AF7':dict(accepted=False,wave=wave.tolist())})
        event=dict(index=0,kind='stimulus',speller=dict(phase='calibration',group=0,target=0,line=0))
        first=examples([trial],[event])[0];trial['channel_trials']['TP9']['wave']=(wave+100).tolist();second=examples([trial],[event])[0]
        self.assertNotIn('AF7',first['features'])
        np.testing.assert_allclose(first['features']['TP9']['spectral'],second['features']['TP9']['spectral'],atol=1e-10)
        for f,n in zip(FAMILIES,[16,3,19]):self.assertEqual(len(first['features']['TP9'][f]),n)
