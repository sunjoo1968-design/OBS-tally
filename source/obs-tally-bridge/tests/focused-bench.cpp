#include <windows.h>
#include <obs-module.h>
#include <obs-frontend-api.h>
#include <cassert>
#include <chrono>
#include <vector>
#include <cstdio>
#include <string>
static std::vector<obs_scene_t*> scenes;
static int lists,entries;
static void list(obs_frontend_source_list *l) {
 ++lists;
 for(auto s:scenes){auto *ref=obs_source_get_ref(obs_scene_get_source(s));da_push_back(l->sources,&ref);++entries;}
}
#define obs_queue_task(kind,fn,param,wait) fn(param)
#define obs_frontend_get_scenes list
#define obs_frontend_get_current_scene_collection() bstrdup("Test")
#define obs_frontend_preview_program_mode_active() true
#define obs_frontend_get_current_preview_scene() obs_source_get_ref(obs_scene_get_source(::scenes[1]))
#define obs_get_output_source(i) obs_source_get_ref(obs_scene_get_source(::scenes[0]))
#if VERSION==111
#include "bridge.cpp"
#else
#include "old.cpp"
#endif
int main(){
 char home[MAX_PATH];GetCurrentDirectoryA(MAX_PATH,home);
 SetCurrentDirectoryW(L"C:/Program Files/obs-studio/bin/64bit");SetDllDirectoryW(L"C:/Program Files/obs-studio/bin/64bit"); assert(obs_startup("en-US",nullptr,nullptr));
 obs_audio_info ai{48000,SPEAKERS_STEREO};assert(obs_reset_audio(&ai)); obs_video_info v{}; v.graphics_module="libobs-d3d11";v.fps_num=30;v.fps_den=1;v.base_width=v.output_width=1280;v.base_height=v.output_height=720;v.output_format=VIDEO_FORMAT_NV12;v.colorspace=VIDEO_CS_709;v.range=VIDEO_RANGE_PARTIAL;v.gpu_conversion=true;
 assert(obs_reset_video(&v)==0);
 obs_source_info info{};info.id="bench";info.type=OBS_SOURCE_TYPE_INPUT;info.output_flags=OBS_SOURCE_VIDEO;
 info.get_name=[](void*){return "Bench";};info.create=[](obs_data_t*,obs_source_t*s)->void*{return s;};info.destroy=[](void*){};
 info.get_width=info.get_height=[](void*)->uint32_t{return 10;};info.video_render=[](void*,gs_effect_t*){};
 obs_register_source(&info);
 std::vector<obs_source_t*> cams;
 for(int i=0;i<24;i++){auto c=obs_source_create("bench",("Camera"+std::to_string(i)).c_str(),nullptr,nullptr);assert(c);cams.push_back(c);}
 for(int i=0;i<300;i++){
  auto scene=obs_scene_create(("Scene"+std::to_string(i)).c_str());assert(scene);scenes.push_back(scene);
  for(int j=4;j<10;j++)assert(obs_scene_add(scene,cams[j]));
  if(i<4)assert(obs_scene_add(scene,cams[i]));
 }
 auto nested=obs_scene_add(scenes[0],obs_scene_get_source(::scenes[2]));assert(nested);
 auto group=obs_scene_add_group(scenes[2],"group");assert(group);
 auto shared=obs_scene_add(obs_sceneitem_group_get_scene(group),cams[3]);assert(shared);
 auto read=[&](bool full){
  Data d(obs_data_create(),obs_data_release);obs_data_set_bool(d.get(),"busOnly",!full);
#if VERSION==111
  static Targets t{"Camera0","Camera1","Camera2","Camera3","Scene0","Scene1","Scene2","Scene3"};
  snapshotUi(d.get(), full?nullptr:&t);
#else
  snapshotUi(d.get());
#endif
  assert(obs_data_get_bool(d.get(),"ready"));
  return std::string(obs_data_get_json(d.get()));
 };

#if VERSION==111
 // Simulate request dispatch on the test UI thread with actual libobs data objects.
 {
  Data req(obs_data_create(),obs_data_release), res(obs_data_create(),obs_data_release);
  obs_data_set_bool(req.get(),"watchBus",true);
  auto ids=names({"Camera0","Camera1","Camera2","Camera3","Scene0","Scene1","Scene2","Scene3"});
  obs_data_set_array(req.get(),"targets",ids.get());
  snapshot(req.get(),res.get(),nullptr);
  auto key=obs_data_get_int(res.get(),"watchId");
  Data timer(obs_data_create(),obs_data_release);
  obs_data_set_bool(timer.get(),"busOnly",true);
  auto activeTargets=liveTargets(GetTickCount64());
  snapshotUi(timer.get(),&activeTargets);
  assert(lastBus == obs_data_get_json(timer.get()));
  assert(strstr(obs_data_get_json(res.get()),"watchId"));
  assert(key>0 && obs_data_get_bool(res.get(),"focused"));
  assert(liveTargets(GetTickCount64()).size()==8);
  Data next(obs_data_create(),obs_data_release), active(obs_data_create(),obs_data_release);
  obs_data_set_bool(next.get(),"watchBus",true);
  obs_data_set_int(next.get(),"watchId",key);
  snapshot(next.get(),active.get(),nullptr);
  assert(obs_data_get_bool(active.get(),"focused") && obs_data_get_int(active.get(),"watchId")==key);
  Data other(obs_data_create(),obs_data_release);
  auto alt=names({"Camera9"});
  obs_data_set_array(req.get(),"targets",alt.get());
  snapshot(req.get(),other.get(),nullptr);
  assert(liveTargets(GetTickCount64()).size()==9);
  assert(lastBus == obs_data_get_json(timer.get()));
  assert(obs_data_get_int(other.get(),"watchId")!=key);
  assert(!strstr(obs_data_get_json(other.get()),"Camera0"));
  stopWatching();
  Data stale(obs_data_create(),obs_data_release);
  snapshot(next.get(),stale.get(),nullptr);
  assert(obs_data_get_bool(stale.get(),"expired"));
  closeWatcher();
  puts("PASS independent targets, watchId, expiry");
 }
#endif
 auto first=read(false);assert(first.find("Camera3")!=std::string::npos && first.find("Camera1")!=std::string::npos);
#if VERSION==111
 assert(first.find("Camera6")==std::string::npos);
#endif
 obs_sceneitem_set_visible(group,false);assert(read(false).find("Camera3")==std::string::npos);
 obs_sceneitem_set_visible(group,true);obs_sceneitem_set_visible(nested,false);assert(read(false).find("Camera2")==std::string::npos);
 obs_sceneitem_set_visible(nested,true);
 assert(read(true).find("Scene299")!=std::string::npos);
 puts("PASS preview, nested scene, hidden group, parent hide, full catalog");
 auto frame=[&](int i){
   auto path=std::string(home)+"/sample"+std::to_string(VERSION)+"-"+std::to_string(i)+".json";
   auto f=fopen(path.c_str(),"wb"); assert(f); fputs(read(false).c_str(),f);fclose(f);
 };
 frame(0);obs_sceneitem_set_visible(nested,false);frame(1);obs_sceneitem_set_visible(nested,true);
 std::swap(scenes[0],scenes[1]);frame(2);std::swap(scenes[0],scenes[1]);
 for(int trial=0;trial<5;trial++){
  lists=entries=0;size_t bytes=0;
  auto start=std::chrono::steady_clock::now();
  for(int i=0;i<750;i++) bytes+=read(false).size();
  auto elapsed=std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-start).count();
  printf("RESULT version=%d ms=%.3f lists=%d entries=%d bytes=%zu\n",VERSION,elapsed,lists,entries,bytes);
 }
 for(auto s:scenes){obs_canvas_scene_remove(s);obs_scene_release(s);}
 obs_wait_for_destroy_queue(); for(auto c:cams)obs_source_release(c); obs_wait_for_destroy_queue();
 obs_shutdown();
}
