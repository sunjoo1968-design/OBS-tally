"""Isolated OBS native path test; never touches the running OBS instance."""
import ctypes as C
import json
import os
import time
from pathlib import Path

root=Path(__file__).resolve().parents[3]
binary=Path(r'C:\Program Files\obs-studio\bin\64bit')
directory=os.add_dll_directory(str(binary))
os.chdir(binary)
lib=C.CDLL(str(binary/'obs.dll'))
bridge=C.CDLL(str(root/'.build-tools/bridge-build/Release/obs-tally-bridge.dll'))
P=C.c_void_p
def api(name,result,*args):
    f=getattr(lib,name); f.restype=result; f.argtypes=list(args); return f
class Video(C.Structure):
    _fields_=[('graphics',C.c_char_p),('fps_num',C.c_uint32),('fps_den',C.c_uint32),('base_width',C.c_uint32),('base_height',C.c_uint32),('output_width',C.c_uint32),('output_height',C.c_uint32),('format',C.c_int),('adapter',C.c_uint32),('gpu',C.c_bool),('colorspace',C.c_int),('range',C.c_int),('scale',C.c_int)]
query=bridge.tally_bridge_root_snapshot; query.restype=P; query.argtypes=[P]
data_json=api('obs_data_get_json',C.c_char_p,P)
data_release=api('obs_data_release',None,P)
def visible(source):
    result=query(source)
    assert result
    try: return {v['name'] for v in json.loads(data_json(result))['visible']}
    finally: data_release(result)
assert api('obs_startup',C.c_bool,C.c_char_p,C.c_char_p,P)(b'en-US',None,None)
sources=[]; scenes=[]; private=[]
try:
    v=Video(b'libobs-d3d11',30,1,1280,720,1280,720,6,0,True,2,1,1)
    assert api('obs_reset_video',C.c_int,C.POINTER(Video))(C.byref(v))==0
    for name in ('image-source','obs-transitions','source-switcher'):
        m=P(); assert api('obs_open_module',C.c_int,C.POINTER(P),C.c_char_p,C.c_char_p)(C.byref(m),str(binary.parent.parent/'obs-plugins/64bit'/f'{name}.dll').encode(),str(binary.parent.parent/'data/obs-plugins'/name).encode())==0
        assert api('obs_init_module',C.c_bool,P)(m)
    create_data=api('obs_data_create',P)
    set_int=api('obs_data_set_int',None,P,C.c_char_p,C.c_longlong)
    set_string=api('obs_data_set_string',None,P,C.c_char_p,C.c_char_p)
    create=api('obs_source_create',P,C.c_char_p,C.c_char_p,P,P)
    add=api('obs_scene_add',P,P,P)
    source_of=api('obs_scene_get_source',P,P)
    scene_create=api('obs_scene_create',P,C.c_char_p)
    def color(name):
        d=create_data()
        for k,value in ((b'width',200),(b'height',150),(b'color',0xffcccccc)): set_int(d,k,value)
        s=create(b'color_source_v3',name.encode(),d,None); data_release(d); assert s; sources.append(s); return s
    c1,c2,caption=color('cam arbitrary 01'),color('right camera'),color('Caption')
    manager=scene_create(b'ME2 Camera Inputs'); scenes.append(manager)
    groups=[]; views=[]
    for i,camera in enumerate((c1,c2)):
        g=api('obs_scene_add_group2',P,P,C.c_char_p,C.c_bool)(manager,f'ME2-camera-{i}'.encode(),True)
        inside=api('obs_sceneitem_group_get_scene',P,P)(g); add(inside,camera)
        view=api('obs_scene_create_private',P,C.c_char_p)(f'private camera view {i}'.encode()); private.append(view)
        add(view,api('obs_sceneitem_get_source',P,P)(g)); groups.append(g); views.append(view)
    fade=api('obs_source_create_private',P,C.c_char_p,C.c_char_p,P)(b'fade_transition',b'Private Fade',None); sources.append(fade)
    api('obs_transition_set_size',None,P,C.c_uint32,C.c_uint32)(fade,1280,720)
    set_target=api('obs_transition_set',None,P,P)
    set_target(fade,source_of(views[0]))
    output=scene_create(b'ME2 SUB Output'); scenes.append(output); add(output,fade); add(output,caption)
    outer=scene_create(b'PGM decorated'); scenes.append(outer); item=add(outer,source_of(output))
    api('obs_set_output_source',None,C.c_uint32,P)(0,source_of(outer)); time.sleep(.3)
    path=visible(source_of(outer)); assert 'cam arbitrary 01' in path and 'right camera' not in path and 'Caption' in path
    assert not any(n.startswith('private camera view') or n=='Private Fade' for n in path)
    assert api('obs_transition_start',C.c_bool,P,C.c_int,C.c_uint32,P)(fade,1,300,source_of(views[1]))
    manual=api('obs_transition_set_manual_time',None,P,C.c_float)
    for t in (.25,.5,.75):
        manual(fade,t); time.sleep(.05)
        path=visible(source_of(outer)); assert {'cam arbitrary 01','right camera','Caption'} <= path, (t,path)
    set_target(fade,source_of(views[1])); time.sleep(.15)
    path=visible(source_of(outer)); assert 'right camera' in path and 'cam arbitrary 01' not in path
    api('obs_sceneitem_set_visible',None,P,C.c_bool)(item,False)
    assert 'right camera' not in visible(source_of(outer)) # selected inactive ME must not tally
    api('obs_sceneitem_set_visible',None,P,C.c_bool)(item,True)
    # Source Switcher: intact decorated camera scenes, arbitrary names.
    camera_scenes=[]
    for i,camera in enumerate((c1,c2)):
        s=scene_create(f'Camera scene arbitrary {i}'.encode()); scenes.append(s); add(s,camera); camera_scenes.append(s)
    d=create_data(); array=api('obs_data_array_create',P)()
    for s in camera_scenes:
        row=create_data(); set_string(row,b'value',api('obs_source_get_name',C.c_char_p,P)(source_of(s)))
        api('obs_data_array_push_back',None,P,P)(array,row); data_release(row)
    api('obs_data_set_array',None,P,C.c_char_p,P)(d,b'sources',array); api('obs_data_array_release',None,P)(array)
    set_string(d,b'transition',b'cut_transition'); set_int(d,b'transition_duration',300)
    switcher=create(b'source_switcher',b'ME1 Source Switcher',d,None); data_release(d); assert switcher; sources.append(switcher)
    api('obs_set_output_source',None,C.c_uint32,P)(0,switcher)
    time.sleep(.3)
    for index,active,inactive in ((0,'cam arbitrary 01','right camera'),(1,'right camera','cam arbitrary 01')):
        api('obs_source_media_set_time',None,P,C.c_longlong)(switcher,index*1000); time.sleep(.15)
        path=visible(switcher); assert active in path and inactive not in path, path
    # OBS Studio private PGM copy keeps its original scene/channel identity.
    duplicate=api('obs_scene_duplicate',P,P,C.c_char_p,C.c_int)
    clone=duplicate(camera_scenes[0],b'Camera scene arbitrary 0',2); private.append(clone)
    assert 'Camera scene arbitrary 0' in visible(source_of(clone)), 'studio private PGM root lost'
    # Preview edits do not rewrite the frozen PGM copy.
    api('obs_sceneitem_set_visible',None,P,C.c_bool)(api('obs_scene_find_source',P,P,C.c_char_p)(camera_scenes[0],b'cam arbitrary 01'),False)
    assert 'cam arbitrary 01' in visible(source_of(clone))
    assert 'cam arbitrary 01' not in visible(source_of(camera_scenes[0]))
    # Do not promote internal view scenes when a public name happens to match.
    collision=scene_create(b'private camera view 0'); scenes.append(collision)
    set_target(fade,source_of(views[0]))
    assert 'private camera view 0' not in visible(source_of(outer))
    set_target(fade,source_of(views[1]))
    for _ in range(100): visible(source_of(outer))
    # OBS allocation count should return to the same warmed baseline after each query.
    count=api('bnum_allocs',C.c_longlong)
    api('obs_wait_for_destroy_queue',None)(); before=count()
    for _ in range(2000): visible(source_of(outer))
    api('obs_wait_for_destroy_queue',None)(); after=count()
    assert after <= before+5, (before,after)
    print(f'PASS native bridge: private Fade MIX, CUT, nested captions, inactive ME, Source Switcher, 2000 snapshots; OBS allocation count {before} -> {after}')
finally:
    api('obs_set_output_source',None,C.c_uint32,P)(0,None)
    for s in reversed(scenes):
        api('obs_canvas_scene_remove',None,P)(s); api('obs_scene_release',None,P)(s)
    for s in reversed(sources): api('obs_source_release',None,P)(s)
    for s in private: api('obs_scene_release',None,P)(s)
    api('obs_wait_for_destroy_queue',None)(); api('obs_shutdown',None)()
