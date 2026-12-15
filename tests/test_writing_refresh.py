import tempfile,time,unittest
from pathlib import Path
from unittest.mock import patch
from collections import deque
from engine import Engine
from windows_bluetooth import decode_battery
from preview_storage import preview_root

class WritingRefresh(unittest.TestCase):
 def test_synthetic_requires_opt_in_and_separate_store(self):
  with tempfile.TemporaryDirectory() as tmp,patch('engine.DATA_ROOT',Path(tmp)):
   e=Engine();live=e.typing
   e.switch_source('simulation');e.times.append(time.time());e.raw.append([1,2,3,4]);e.filtered.append([1,2,3,4])
   with self.assertRaisesRegex(ValueError,'Confirm synthetic'):e.typing_request('typing/start',{'capture':'editor'})
   self.assertFalse(live.running)
   result=e.typing_request('typing/start',{'capture':'editor','synthetic':True})
   self.assertEqual(result['session']['source'],'simulation');self.assertTrue(result['running'])
   self.assertEqual(e.typing.root,preview_root(tmp)/'typing');self.assertFalse((Path(tmp)/'synthetic').exists())
   self.assertEqual(list(live.root.iterdir()),[])
   with self.assertRaises(ValueError):e.switch_source('live')
   e.typing_request('typing/stop',{});e.switch_source('live')
   e.times.append(time.time());e.raw.append([1,2,3,4]);e.filtered.append([1,2,3,4])
   real=e.typing_request('typing/start',{'capture':'editor'})
   self.assertIs(e.typing,live);self.assertEqual(real['session']['source'],'live');e.typing_request('typing/stop',{})
 def test_battery_protocol_boundary_and_invalid_packets(self):
  for percent in (0,12.5,20,100):
   packet=b'\x00\x01'+int(percent*512).to_bytes(2,'big')+bytes(16)
   self.assertEqual(decode_battery(packet)['percent'],percent)
  for packet in (bytes(3),b'\x00\x01\xff\xff'+bytes(16)):
   with self.assertRaises(ValueError):decode_battery(packet)
 def test_battery_stale_simulation_and_disconnected_suppression(self):
  e=Engine.__new__(Engine);e.battery=None;e.source='live';e.times=deque([100])
  with patch('engine.time.time',return_value=100):
   for invalid in (float('nan'),-1,101,True,'20'):e.ingest_battery({'percent':invalid})
   self.assertIsNone(e.battery)
   e.ingest_battery({'percent':12.5});self.assertEqual(e.battery_state()['percent'],12.5)
   e.source='simulation';self.assertIsNone(e.battery_state());e.source='live'
  with patch('engine.time.time',return_value=103):self.assertIsNone(e.battery_state())
  e.times.append(221)
  with patch('engine.time.time',return_value=221):self.assertIsNone(e.battery_state())
if __name__=='__main__':unittest.main()
