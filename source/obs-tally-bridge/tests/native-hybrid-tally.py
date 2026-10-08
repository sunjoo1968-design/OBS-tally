"""Hybrid ME1 private-copy identities; actual copied visibility, never Preview state."""
from pathlib import Path
base=Path(__file__).with_name('native-tally.py')
code=base.read_text(encoding='utf-8')
marker='    for _ in range(100): visible(source_of(outer))'
probe='''    import os
    plugin = Path(os.environ['CAMERA_MIX_HYBRID_DLL'])
    module = P()
    assert api('obs_open_module',C.c_int,C.POINTER(P),C.c_char_p,C.c_char_p)(C.byref(module),str(plugin).encode(),str(plugin.parent).encode()) == 0
    assert api('obs_init_module',C.c_bool,P)(module)
    uuid=api('obs_source_get_uuid',C.c_char_p,P)
    raw_item=api('obs_scene_find_source',P,P,C.c_char_p)(camera_scenes[0],b'cam arbitrary 01')
    api('obs_sceneitem_set_visible',None,P,C.c_bool)(raw_item,True)
    api('obs_source_media_set_time',None,P,C.c_longlong)(switcher,0);time.sleep(.2)
    settings=create_data();set_string(settings,b'live_uuid',uuid(switcher));set_string(settings,b'snapshot_uuid',uuid(source_of(camera_scenes[0])))
    hybrid=create(b'camera_mix_hybrid_output',b'Hybrid ME1 Output Source',settings,None);data_release(settings)
    assert hybrid;sources.append(hybrid)
    hybrid_output=scene_create(b'Hybrid ME1 PGM Output');scenes.append(hybrid_output);add(hybrid_output,hybrid)
    frozen=duplicate(hybrid_output,b'Hybrid ME1 PGM Output',3);assert frozen;private.append(frozen)
    original_path=visible(source_of(frozen))
    assert {'Hybrid ME1 PGM Output','Camera scene arbitrary 0','cam arbitrary 01'} <= original_path,original_path
    assert 'right camera' not in original_path,original_path
    # Both source and scene assignments must survive full PRIVATE_COPY.
    api('obs_sceneitem_set_visible',None,P,C.c_bool)(raw_item,False)
    api('obs_source_media_set_time',None,P,C.c_longlong)(switcher,1000)
    settings=api('obs_source_get_settings',P,P)(hybrid);set_string(settings,b'snapshot_uuid',uuid(source_of(camera_scenes[1])))
    api('obs_source_update',None,P,P)(hybrid,settings);data_release(settings);time.sleep(.2)
    preview_path=visible(source_of(hybrid_output));program_path=visible(source_of(frozen))
    assert 'right camera' in preview_path and 'cam arbitrary 01' not in preview_path,preview_path
    assert 'cam arbitrary 01' in program_path and 'right camera' not in program_path,program_path
    # NEXT TAKE reflects the next camera and removes the earlier PGM identity.
    next_pgm=duplicate(hybrid_output,b'Hybrid ME1 PGM Output',3);assert next_pgm;private.append(next_pgm)
    path=visible(source_of(next_pgm))
    assert {'Camera scene arbitrary 1','right camera'} <= path and 'Camera scene arbitrary 0' not in path,path
    # ME2 private view aliases remain internal even if their names collide.
    settings=create_data();set_string(settings,b'live_uuid',uuid(fade));set_string(settings,b'snapshot_uuid',uuid(source_of(views[0])))
    hybrid2=create(b'camera_mix_hybrid_output',b'Hybrid ME2 Output Source',settings,None);data_release(settings)
    assert hybrid2;sources.append(hybrid2)
    copied2=api('obs_source_duplicate',P,P,C.c_char_p,C.c_bool)(hybrid2,b'Frozen ME2',True);assert copied2;sources.append(copied2)
    path=visible(copied2)
    assert 'cam arbitrary 01' in path and 'right camera' not in path and 'private camera view 0' not in path,path
    cut=api('obs_source_create_private',P,C.c_char_p,C.c_char_p,P)(b'cut_transition',b'Cut actual path',None);assert cut;sources.append(cut)
    set_target(cut,source_of(camera_scenes[0]))
    assert api('obs_transition_start',C.c_bool,P,C.c_int,C.c_uint32,P)(cut,0,300,source_of(camera_scenes[1]))
    path=visible(cut)
    assert 'right camera' in path and 'Camera scene arbitrary 0' not in path,path
    count=api('bnum_allocs',C.c_longlong)
    for _ in range(100):visible(source_of(frozen))
    api('obs_wait_for_destroy_queue',None)();before=count()
    for _ in range(2000):visible(source_of(frozen))
    api('obs_wait_for_destroy_queue',None)();after=count()
    assert after == before,(before,after)
    print('PASS Hybrid ME1 full copy: scene/source PGM identity, independent Preview, next TAKE; ME2 preserved; allocations',before,'->',after,flush=True)
'''
at=code.index(marker);code=code[:at]+probe+code[at:]
exec(compile(code,str(base),'exec'),{'__file__':str(base),'__name__':'__main__'})
