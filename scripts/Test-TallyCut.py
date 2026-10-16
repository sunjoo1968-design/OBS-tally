"""Isolated libobs CUT stress test; no frontend, settings, sockets or live OBS."""
import ctypes as C
import json
import os
from pathlib import Path
import sys
import threading
import time

runtime, bridge_path = map(lambda p: Path(p).resolve(), sys.argv[1:3])
binary = runtime / 'bin/64bit'
dll_directory = os.add_dll_directory(str(binary))
os.chdir(binary)
lib = C.CDLL(str(binary / 'obs.dll'))
bridge = C.CDLL(str(bridge_path))
P = C.c_void_p
def api(name, result, *args):
    fn = getattr(lib, name); fn.restype = result; fn.argtypes = list(args); return fn
class Video(C.Structure):
    _fields_ = [('graphics', C.c_char_p)] + [(k, C.c_uint32) for k in ('fps_num','fps_den','width','height','out_width','out_height','format','adapter')] + [('gpu',C.c_bool)] + [(k,C.c_int) for k in ('colorspace','range','scale')]
assert api('obs_startup',C.c_bool,C.c_char_p,C.c_char_p,P)(b'en-US',None,None)
sources, scenes = [], []
stop = threading.Event()
worker = None
try:
    video = Video(b'libobs-d3d11',60,1,640,360,640,360,6,0,True,2,1,1)
    assert api('obs_reset_video',C.c_int,C.POINTER(Video))(C.byref(video)) == 0
    for name in ('image-source','obs-transitions'):
        module = P()
        module_path = runtime/'obs-plugins/64bit'/f'{name}.dll'
        data_path = runtime/'data/obs-plugins'/name
        if not module_path.exists():
            module_path = runtime/'core'/name/f'{name}.dll'
            data_path = runtime/'core'/name/'data'
        assert api('obs_open_module',C.c_int,C.POINTER(P),C.c_char_p,C.c_char_p)(C.byref(module),str(module_path).encode(),str(data_path).encode()) == 0
        assert api('obs_init_module',C.c_bool,P)(module)
    create = api('obs_source_create',P,C.c_char_p,C.c_char_p,P,P)
    scene_source = api('obs_scene_get_source',P,P)
    for name in (b'CUT-Camera-A',b'CUT-Camera-B'):
        camera = create(b'color_source_v3',name,None,None); assert camera; sources.append(camera)
        scene = api('obs_scene_create',P,C.c_char_p)(name+b'-Scene'); assert scene; scenes.append(scene)
        assert api('obs_scene_add',P,P,P)(scene,camera)
    cut = api('obs_source_create_private',P,C.c_char_p,C.c_char_p,P)(b'cut_transition',b'CUT stress',None)
    assert cut; sources.append(cut)
    api('obs_transition_set',None,P,P)(cut,scene_source(scenes[0]))
    api('obs_set_output_source',None,C.c_uint32,P)(0,cut)
    start = api('obs_transition_start',C.c_bool,P,C.c_int,C.c_uint32,P)
    query = bridge.tally_bridge_root_snapshot; query.restype = P; query.argtypes = [P]
    json_of = api('obs_data_get_json',C.c_char_p,P)
    release = api('obs_data_release',None,P)
    def sample():
        result = query(cut); assert result
        try: return {item['name'] for item in json.loads(json_of(result))['visible']}
        finally: release(result)
    for i in range(100):
        api('obs_transition_set',None,P,P)(cut,scene_source(scenes[i%2]))
        visible = sample()
        assert (b'CUT-Camera-A',b'CUT-Camera-B')[i%2].decode() in visible, visible
    failures = []
    def cuts():
        try:
            for i in range(1000):
                if stop.is_set(): break
                start(cut,0,0,scene_source(scenes[i%2]))
                time.sleep(.001)
        except BaseException as exc: failures.append(exc)
    worker = threading.Thread(target=cuts); worker.start()
    for i in range(4000):
        visible = sample()
        assert {'CUT-Camera-A','CUT-Camera-B'} & visible, (i,visible)
    stop.set(); worker.join(); assert not failures, failures
    print('PASS: 100 exact CUT destinations, 4000 snapshots under concurrent rapid CUTs; no empty program path')
finally:
    stop.set()
    if worker: worker.join()
    api('obs_set_output_source',None,C.c_uint32,P)(0,None)
    # Release transition before scene ownership.
    for source in reversed(sources): api('obs_source_release',None,P)(source)
    for scene in reversed(scenes):
        api('obs_canvas_scene_remove',None,P)(scene)
        api('obs_scene_release',None,P)(scene)
    api('obs_wait_for_destroy_queue',None)()
    api('obs_shutdown',None)()
