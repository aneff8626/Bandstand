import json, tempfile, unittest, hashlib, time
from pathlib import Path
from unittest.mock import patch
import numpy as np

from athena_optics import OpticalMonitor
from cumulative_semantic import fit_cumulative, connect
from semantic_decoder import SemanticModel, unit
from writing_fusion import PreviousWriting, combine
from writing_sensors import SensorHistory, features, SIZES


class FusionTests(unittest.TestCase):
    def test_real_feature_pipeline_and_dropout(self):
        t=np.arange(64*42)/64
        x=np.full((len(t),16),80000.)
        for i in range(8,16):
            x[:,i]+=500*np.sin(2*np.pi*1.2*t+i)+60*np.cos(t*(.02*i))
        rows=np.column_stack((t,x)).tolist()
        motion={k:[(stamp,[0.,.1,0.]) for stamp in t[-180:]] for k in ('acc','gyro')}
        out=features(OpticalMonitor(),42,motion,rows,[])
        self.assertEqual({k:len(v) for k,v in out.items()}, SIZES)
        json.dumps(out,allow_nan=False)
        self.assertEqual(set(features(OpticalMonitor(),42,motion,rows,[41.6])),{'motion'})
        self.assertEqual(set(features(OpticalMonitor(),42,motion,[],[])),{'motion'})
        self.assertFalse(features(OpticalMonitor(),44,motion,rows,[]).get('pulse'))
        h=SensorHistory()
        h.history.extend([(20,{'motion':[]}), (21,out)])
        self.assertNotIn('activation',h.before(21)[1])
        self.assertIn('activation',h.before(21.1)[1])
        self.assertFalse(h.before(24)[1])

    def test_prior_never_uses_current_or_future_phrase(self):
        p=PreviousWriting()
        with patch('semantic_decoder.encode',return_value=np.eye(3)) as embed:
            for i,word in enumerate(['First','complete','phrase.']):
                p.observe(dict(onset=1+i,committed=1.1+i,typed=word,label=word))
                if i<2: self.assertIsNone(p.current)
            for _ in range(100):
                if p.current:break
                time.sleep(.01)
            self.assertIsNotNone(p.current)
            self.assertIsNone(p.before(3.1))
            embed.assert_called_once_with(['First complete phrase.'])
            p.current=(3.2,np.eye(3)[0])
            self.assertIsNone(p.before(3.2))
            self.assertIsNotNone(p.before(3.4))
            self.assertIsNone(p.before(9))
            p.reset()
            self.assertIsNone(p.before(3.4))

    def test_forward_fusion_checkpoint_and_sensor_exclusions(self):
        def embed(texts):
            return unit(np.array([np.random.default_rng(int(hashlib.sha256(x.encode()).hexdigest()[:8],16)).normal(size=8) for x in texts]))
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            seq=np.ones((120,4,10));q=np.ones((120,4));pos=np.arange(120)*.5-59.75
            for day in range(5):
                folder=root/str(day);folder.mkdir()
                (folder/'session.json').write_text(json.dumps({'source':'live','prediction_delay':int(day==4)}))
                rows=[]
                for i in range(30):
                    onset=1700000000+day*86400+i*3
                    f=folder/(str(i)+'.npz')
                    groups={k:[1+i*.01]*n for k,n in SIZES.items()}
                    np.savez(f,sequence=seq,quality=q,positions=pos,sensors_v1=json.dumps(groups),
                             sensor_available=onset+(1 if i==0 else -1))
                    for j in range(3):
                        word=f'{day}-{i}-{j}'+('.' if j==2 else '')
                        rows.append(dict(id=str(3*i+j),onset=onset+j,typed=word,label=word,committed=onset+j+.2,
                                         accepted={'context':True},context_file=str(f.relative_to(root))))
                (folder/'trials.jsonl').write_text(''.join(json.dumps(r)+'\n' for r in rows))
            path,report=fit_cumulative(root,1,embed)
            a=report['forward']
            self.assertEqual(a['train_n'],60)
            self.assertEqual(a['scores']['n'],60)
            self.assertEqual(a['sensor_scores']['n'],58)
            self.assertEqual(a['sensor_training']['motion'],116)
            m=SemanticModel(path)
            self.assertEqual(set(m.sensor_models),set(SIZES))
            self.assertEqual(m.predict(seq,q,pos)['inputs'],['eeg'])
            r=m.predict(seq,q,pos,np.eye(8)[0],groups)
            self.assertEqual(set(r['inputs']),set(SIZES)|{'eeg','writing'})
            self.assertIn('all_info',a['sensor_scores'])
            self.assertIn('writing_eeg',a['scores'])
            self.assertNotIn('all_info',a['scores'])
            db=connect(root)
            db.execute('DELETE FROM examples')
            self.assertFalse(db.execute('SELECT count(*) FROM writing_inputs').fetchone()[0])
            db.close()
