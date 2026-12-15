import json,tempfile,unittest
from pathlib import Path
from saved_writing import saved_writing

class ParticipantWritingTests(unittest.TestCase):
 def test_group_history_and_keep_participants_separate(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=Path(tmp)/'typing';root.mkdir();contexts=Path(tmp)/'participant-context';contexts.mkdir()
   def add(ident,subject,words,source='muse'):
    d=root/ident;d.mkdir();(d/'session.json').write_text(json.dumps(dict(id=ident,started=10,ended=70,source=source,decoder_report={'accuracy':.8})))
    (d/'trials.jsonl').write_text('\n'.join(json.dumps({'accepted':{'context':True}}) for _ in range(words)))
    if subject:(contexts/(ident+'.json')).write_text(json.dumps({'session_id':ident,'fields':{'subject':subject}}))
   add('one','',2);add('two','',3)
   result=saved_writing(root,'one',participant=True)
   self.assertEqual(result['history'],dict(words=5,usable_words=5,duration_seconds=120,sessions=2))
   self.assertEqual(result['decoder']['accuracy'],.8)
   add('three','Student A',4);add('four','Student A',6);add('demo','',100,'simulation')
   result=saved_writing(root,'three',participant=True)
   self.assertEqual(result['history']['words'],10);self.assertEqual(result['history']['sessions'],2)
   self.assertIsNone(result['decoder'])
   self.assertEqual(saved_writing(root,'one',participant=True)['history']['words'],5)
   self.assertEqual(saved_writing(root,'one')['history']['words'],2)
   with self.assertRaises(ValueError):saved_writing(root,'../typing',participant=True)
