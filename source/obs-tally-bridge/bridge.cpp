#include <windows.h>
#include <obs-module.h>
#include <util/platform.h>
#include <obs-frontend-api.h>
#include "vendor/obs-websocket-api.h"
#include <algorithm>
#include <atomic>
#include <memory>
#include <iterator>
#include <set>
#include <stdexcept>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

OBS_DECLARE_MODULE()
MODULE_EXPORT uint32_t sunjoo_obs_link_contract(void) { return 2; }
MODULE_EXPORT const char *obs_module_version() { return TALLY_VERSION; }
MODULE_EXPORT const char *obs_module_name() { return "SJ-Tally"; }
MODULE_EXPORT const char *obs_module_description() { return "SJ-Tally actual visible-source tally · SunjooAn · " TALLY_VERSION; }
MODULE_EXPORT const char *obs_module_author() { return "SunjooAn"; }
using Ref = std::unique_ptr<obs_source_t, decltype(&obs_source_release)>;
using Data = std::unique_ptr<obs_data_t, decltype(&obs_data_release)>;
using Array = std::unique_ptr<obs_data_array_t, decltype(&obs_data_array_release)>;
static obs_websocket_vendor vendor = nullptr;
static bool collectionChanging = false;
static std::atomic<bool> stopping{false};
static bool frontendExitSeen = false;

using Targets = std::set<std::string>;
struct Graph {
    const Targets *focus = nullptr;
    bool directLink = false;
    struct Edge { Ref child; bool visible; int64_t itemId; };
    std::unordered_map<obs_source_t *, std::vector<Edge>> cache;
    std::set<std::string> publicScenes;
    std::unordered_map<obs_source_t *, std::string> rootAliases;
    // Only the outer transition's scene endpoints can be studio scene copies.
    // Private Camera MIX view scenes are not aliased merely by matching a name.
    void registerRootAliases(obs_source_t *root) {
        std::unordered_set<obs_source_t *> visited;
        auto walk = [&](auto &&self, obs_source_t *node) -> void {
            if (!node || !visited.insert(node).second) return;
            if (visited.size() > 8192) throw std::runtime_error("Root limit exceeded");
            if (obs_source_is_scene(node)) {
                const std::string name = obs_source_get_name(node);
                if (obs_obj_is_private(node)) {
                    if (focus) {
                        Ref original(obs_get_source_by_name(name.c_str()), obs_source_release);
                        if (original && obs_source_is_scene(original.get())) rootAliases[node] = name;
                    } else if (publicScenes.count(name)) rootAliases[node] = name;
                }
                return;
            }
            if (obs_source_get_type(node) == OBS_SOURCE_TYPE_TRANSITION)
                for (const auto &edge : children(node)) if (edge.visible) self(self, edge.child.get());
        };
        walk(walk, root);
        registerHybridAliases(root);
    }
    // Hybrid marks the copied camera scene/view with its exact original UUID.
    // Alias identities inside that snapshot, but always traverse COPY visibility.
    // Scene item IDs plus name/type guards avoid aliasing replaced inputs.
    void registerHybridAliases(obs_source_t *root) {
        std::unordered_set<obs_source_t *> visited, paired;
        auto pair = [&](auto &&self, obs_source_t *copy, obs_source_t *original, size_t depth) -> void {
            if (!copy || !original || copy == original || !paired.insert(copy).second) return;
            if (depth > 128 || paired.size() > 8192) throw std::runtime_error("Hybrid alias limit exceeded");
            const char *copyId = obs_source_get_unversioned_id(copy);
            const char *originalId = obs_source_get_unversioned_id(original);
            if (!copyId || !originalId || strcmp(copyId, originalId)) return;
            if (obs_obj_is_private(copy) && !obs_obj_is_private(original))
                rootAliases[copy] = obs_source_get_name(original);
            if (!obs_group_or_scene_from_source(copy) || !obs_group_or_scene_from_source(original)) return;
            std::unordered_map<int64_t, obs_source_t *> originals;
            std::unordered_map<std::string, obs_source_t *> identities;
            auto identity = [](obs_source_t *source) {
                const char *id = obs_source_get_unversioned_id(source);
                return std::string(obs_source_get_name(source)) + "\x1f" + (id ? id : "");
            };
            for (const auto &edge : children(original)) {
                originals.emplace(edge.itemId, edge.child.get());
                auto entry = identities.emplace(identity(edge.child.get()), edge.child.get());
                if (!entry.second && entry.first->second != edge.child.get()) entry.first->second = nullptr;
            }
            for (const auto &edge : children(copy)) {
                auto found = originals.find(edge.itemId);
                obs_source_t *source = found == originals.end() ? nullptr : found->second;
                const auto key = identity(edge.child.get());
                // OBS creates new scene-item IDs for private duplicates. Fallback
                // is limited to a unique name/type INSIDE the paired original.
                if (!source || identity(source) != key) {
                    auto match = identities.find(key);
                    source = match == identities.end() ? nullptr : match->second;
                }
                if (!source) continue;
                self(self, edge.child.get(), source, depth + 1);
            }
        };
        auto walk = [&](auto &&self, obs_source_t *node, size_t depth, bool snapshotPath = false) -> void {
            if (!node || !visited.insert(node).second) return;
            if (depth > 128 || visited.size() > 8192) throw std::runtime_error("Hybrid path limit exceeded");
            const char *id = obs_source_get_unversioned_id(node);
            snapshotPath = snapshotPath || (id && !strcmp(id, "camera_mix_hybrid_output") && obs_obj_is_private(node));
            if (snapshotPath && obs_obj_is_private(node)) {
                Data meta(obs_source_get_private_settings(node), obs_data_release);
                const char *uuid = obs_data_get_string(meta.get(), "camera_mix_hybrid_original_uuid");
                if (uuid && *uuid && strlen(uuid) <= 64) {
                    Ref original(obs_get_source_by_uuid(uuid), obs_source_release);
                    if (original) pair(pair, node, original.get(), 0);
                }
            }
            for (const auto &edge : children(node)) if (edge.visible) self(self, edge.child.get(), depth + 1, snapshotPath);
        };
        walk(walk, root, 0);
    }
    std::string publicName(obs_source_t *source) const {
        auto alias = rootAliases.find(source);
        if (alias != rootAliases.end()) return alias->second;
        return obs_obj_is_private(source) ? "" : obs_source_get_name(source);
    }
    std::unordered_map<std::string, std::set<std::string>> busViews(obs_source_t *root) {
        std::unordered_map<std::string, std::set<std::string>> rows;
        std::unordered_set<obs_source_t *> visited;
        auto walk = [&](auto &&self, obs_source_t *node, size_t depth) -> void {
            if (!node || !visited.insert(node).second) return;
            if (depth > 128 || visited.size() > 8192) throw std::runtime_error("Bus limit exceeded");
            const auto name = publicName(node);
            if (focus ? (!name.empty() && obs_source_is_scene(node) && !obs_source_is_group(node)) : publicScenes.count(name)) {
                auto path = visible(node); path.erase(name);
                if (!focus || focus->count(name) || !path.empty())
                    rows[name].insert(path.begin(), path.end());
            }
            for (const auto &edge : children(node)) if (edge.visible) self(self, edge.child.get(), depth + 1);
        };
        walk(walk, root, 0); return rows;
    }
    const std::vector<Edge> &children(obs_source_t *source) {
        auto entry = cache.try_emplace(source);
        auto &edges = entry.first->second;
        if (!entry.second || !source) return edges;
        if (cache.size() > 8192) throw std::runtime_error("Node limit exceeded");
        auto append = [&](obs_source_t *child, bool visible, int64_t itemId = -1) {
            Ref ref(obs_source_get_ref(child), obs_source_release);
            if (ref) edges.push_back({std::move(ref), visible, itemId});
        };
        // The controller returns retained endpoints from this exact bus.
        // Older modules and ordinary OBS sources use the normal graph below.
        if (!strcmp(obs_source_get_unversioned_id(source), "camera_mix_hybrid_output")) {
            calldata_t data{};
            const bool ok = proc_handler_call(obs_source_get_proc_handler(source), "obs_link_state_v1", &data);
            Ref a(static_cast<obs_source_t *>(calldata_ptr(&data, "a")), &obs_source_release);
            Ref b(static_cast<obs_source_t *>(calldata_ptr(&data, "b")), &obs_source_release);
            calldata_free(&data);
            if (ok && a) {
                directLink = true;
                append(a.get(), true);
                if (b) append(b.get(), true);
                return edges;
            }
        }
        if (auto *scene = obs_group_or_scene_from_source(source)) {
            obs_scene_enum_items(scene, [](obs_scene_t *, obs_sceneitem_t *item, void *p) {
                auto &add = *static_cast<decltype(append) *>(p);
                add(obs_sceneitem_get_source(item), obs_sceneitem_visible(item), obs_sceneitem_get_id(item)); return true;
            }, &append);
        } else {
            const char *id = obs_source_get_unversioned_id(source);
            const bool cut = obs_source_get_type(source) == OBS_SOURCE_TYPE_TRANSITION && id && !strcmp(id, "cut_transition");
            const bool fade = obs_source_get_type(source) == OBS_SOURCE_TYPE_TRANSITION && id && !strcmp(id, "fade_transition");
            if (cut) {
                // Obtain identity and lifetime in one read. The render thread can
                // swap endpoints between enumeration and get_active_source().
                Ref target(obs_transition_get_active_source(source), obs_source_release);
                if (target) append(target.get(), true);
                return edges;
            }
            float time = 0.5f;
            auto active = [&](obs_source_t *child) {
                if (fade && edges.empty()) time = obs_transition_get_time(source);
                append(child, true);
            };
            // Snapshot references under the enumerator lock, recurse only after it returns.
            obs_source_enum_active_sources(source, [](obs_source_t *, obs_source_t *child, void *p) {
                (*static_cast<decltype(active) *>(p))(child);
            }, &active);
            if (fade && edges.size() == 2) { edges[0].visible = time < 1.0f; edges[1].visible = time > 0.0f; }
        }
        return edges;
    }
    std::set<std::string> visible(obs_source_t *root) {
        std::set<std::string> result;
        std::unordered_set<obs_source_t *> visited;
        auto walk = [&](auto &&self, obs_source_t *node, size_t depth) -> void {
            if (!node || !visited.insert(node).second) return;
            if (depth > 128 || visited.size() > 8192) throw std::runtime_error("Path limit exceeded");
            const auto name = publicName(node);
            if (!name.empty() && (!focus || focus->count(name))) result.insert(name);
            for (const auto &edge : children(node)) if (edge.visible) self(self, edge.child.get(), depth + 1);
        };
        walk(walk, root, 0); return result;
    }
};
static Array names(const std::set<std::string> &values) {
    Array array(obs_data_array_create(), obs_data_array_release);
    for (const auto &name : values) {
        Data item(obs_data_create(), obs_data_release);
        obs_data_set_string(item.get(), "name", name.c_str()); obs_data_array_push_back(array.get(), item.get());
    }
    return array;
}
// Exported for isolated libobs lifecycle/transition tests; returned data is owned by caller.
MODULE_EXPORT obs_data_t *tally_bridge_root_snapshot(obs_source_t *root) {
    try {
        Graph graph;
        obs_enum_scenes([](void *p, obs_source_t *scene) {
            static_cast<Graph *>(p)->publicScenes.insert(obs_source_get_name(scene)); return true;
        }, &graph);
        graph.registerRootAliases(root);
        auto visible = names(graph.visible(root));
        auto *data = obs_data_create(); obs_data_set_array(data, "visible", visible.get()); return data;
    } catch (...) { return nullptr; }
}
static void snapshotUi(obs_data_t *response, const Targets *focus = nullptr) {
    obs_data_set_int(response, "protocol", 1);
    obs_data_set_string(response, "version", TALLY_VERSION);
    obs_data_set_string(response, "author", "SunjooAn");
    obs_data_set_string(response, "suite", "Sunjoo OBS Link");
    obs_data_set_int(response, "suite_contract", 2);
    obs_data_set_bool(response, "ready", false);
    if (stopping.load(std::memory_order_acquire) || collectionChanging) return;
    for (const char *moduleName : {"camera-mix-hybrid", "obs-multiview-plus"}) {
        auto *module = obs_get_module(std::string(moduleName) == "camera-mix-hybrid" ? "sj-controller" : "sj-multiview");
        if (!module) module = obs_get_module(moduleName); // Keep existing contract keys during migration.
        std::string label = module ? obs_get_module_name(module) : "";
        if (module && (label == "OBS Link Controller" || label == "OBS Link Multiview" ||
                       label == "SJ-Controller" || label == "SJ-Multiview")) {
            auto version = reinterpret_cast<const char *(*)()>(os_dlsym(obs_get_module_lib(module), "obs_module_version"));
            if (version) label += std::string(" ") + version();
        }
        obs_data_set_string(response, moduleName, label.c_str());
        auto contract = module ? reinterpret_cast<uint32_t (*)()>(os_dlsym(obs_get_module_lib(module), "sunjoo_obs_link_contract")) : nullptr;
        obs_data_set_int(response, (std::string(moduleName) + "_contract").c_str(), contract ? contract() : 0);
    }

    struct Scenes {
        obs_frontend_source_list list{};
        ~Scenes() { obs_frontend_source_list_free(&list); }
    } scenes;
    // In focused mode discover roots only along the active PGM/PVW paths.
    if (!focus) obs_frontend_get_scenes(&scenes.list);
    if (scenes.list.sources.num > 512) return;
    char *collection = obs_frontend_get_current_scene_collection();
    obs_data_set_string(response, "collection", collection ? collection : ""); bfree(collection);
    try {
        Graph graph;
        graph.focus = focus;
        Array rows(obs_data_array_create(), obs_data_array_release);
        for (size_t i = 0; i < scenes.list.sources.num; ++i)
            graph.publicScenes.insert(obs_source_get_name(scenes.list.sources.array[i]));
        const bool busOnly = obs_data_get_bool(response, "busOnly");
        for (size_t i = 0; !busOnly && i < scenes.list.sources.num; ++i) {
            auto *root = scenes.list.sources.array[i];
            std::string name = obs_source_get_name(root); graph.publicScenes.insert(name);
            auto visible = graph.visible(root);
            std::set<std::string> all;
            // Full-tree callback only copies names: no recursive API calls while OBS holds locks.
            obs_source_enum_full_tree(root, [](obs_source_t *, obs_source_t *child, void *p) {
                if (!obs_obj_is_private(child)) static_cast<std::set<std::string> *>(p)->insert(obs_source_get_name(child));
            }, &all);
            if (all.size() > 8192) throw std::runtime_error("Inventory limit exceeded");
            visible.erase(name); all.erase(name);
            Data row(obs_data_create(), obs_data_release);
            auto a = names(all), v = names(visible);
            obs_data_set_string(row.get(), "name", name.c_str());
            obs_data_set_array(row.get(), "all", a.get()); obs_data_set_array(row.get(), "visible", v.get());
            obs_data_array_push_back(rows.get(), row.get());
        }
        Ref program(obs_get_output_source(0), obs_source_release);
        if (!program) program.reset(obs_frontend_get_current_scene());
        Ref preview(obs_frontend_preview_program_mode_active() ? obs_frontend_get_current_preview_scene() : nullptr, obs_source_release);
        auto roots = [&](obs_source_t *root) {
            const auto path = graph.visible(root);
            std::set<std::string> result;
            std::set_intersection(path.begin(), path.end(), graph.publicScenes.begin(), graph.publicScenes.end(), std::inserter(result, result.end()));
            return names(result);
        };
        graph.registerRootAliases(program.get()); graph.registerRootAliases(preview.get());
        auto views = [&](obs_source_t *root) {
            Array result(obs_data_array_create(), obs_data_array_release);
            for (const auto &entry : graph.busViews(root)) {
                Data row(obs_data_create(), obs_data_release); auto path = names(entry.second);
                obs_data_set_string(row.get(), "name", entry.first.c_str());
                obs_data_set_array(row.get(), "visible", path.get()); obs_data_array_push_back(result.get(), row.get());
            }
            return result;
        };
        if (focus) {
            auto pgm = views(program.get()), pvw = views(preview.get());
            obs_data_set_array(response, "programViews", pgm.get());
            obs_data_set_array(response, "previewViews", pvw.get());
            obs_data_set_bool(response, "focused", true);
            obs_data_set_bool(response, "controller_direct", graph.directLink);
            obs_data_set_bool(response, "ready", true);
            return;
        }
        auto pgm = roots(program.get()), pvw = roots(preview.get());
        auto pgmViews = views(program.get()), pvwViews = views(preview.get());
        obs_data_set_array(response, "programViews", pgmViews.get());
        obs_data_set_array(response, "previewViews", pvwViews.get());
        obs_data_set_array(response, "scenes", rows.get());
        obs_data_set_array(response, "programScenes", pgm.get()); obs_data_set_array(response, "previewScenes", pvw.get());
        obs_data_set_bool(response, "controller_direct", graph.directLink);
        obs_data_set_bool(response, "ready", true);
    } catch (const std::exception &error) { obs_data_set_string(response, "error", error.what()); }
}
// All subscription state and OBS graph access stay on the frontend thread.
// A message-only window avoids leaving TIMERPROC callbacks after unload.
static HWND watcher = nullptr;
static HINSTANCE instance = nullptr;
static constexpr wchar_t watchClass[] = L"SJ.Tally.Bus.110";
static ULONGLONG leaseUntil = 0, lastPulse = 0;
static long long revision = 0;
static std::string lastBus;
static bool sampling = false;
// Independent authenticated hubs may share the same OBS instance. Expire interests
// individually and broadcast only a revision number for the union of live targets.
static std::unordered_map<std::string, ULONGLONG> interests;
static ULONGLONG unrestrictedUntil = 0;
struct Subscription { Targets names; ULONGLONG expires; };
static std::unordered_map<long long, Subscription> subscriptions;
static long long nextSubscription = 1;
static void pruneSubscriptions(ULONGLONG now) {
    for (auto it = subscriptions.begin(); it != subscriptions.end();) {
        if (it->second.expires <= now) it = subscriptions.erase(it);
        else ++it;
    }
}
static Targets liveTargets(ULONGLONG now) {
    Targets result;
    for (auto it = interests.begin(); it != interests.end();) {
        if (it->second <= now) it = interests.erase(it);
        else { if (now >= unrestrictedUntil) result.insert(it->first); ++it; }
    }
    return result;
}

static void stopWatching() {
    if (watcher) KillTimer(watcher, 1);
    leaseUntil = lastPulse = 0;
    lastBus.clear();
    subscriptions.clear(); interests.clear(); unrestrictedUntil = 0;
}
static void closeWatcher() {
    stopWatching();
    if (watcher) DestroyWindow(watcher);
    watcher = nullptr;
    if (instance) UnregisterClassW(watchClass, instance);
    instance = nullptr;
}
static LRESULT CALLBACK onWatch(HWND hwnd, UINT msg, WPARAM id, LPARAM arg) {
    if (msg != WM_TIMER || id != 1) return DefWindowProcW(hwnd, msg, id, arg);
    const auto now = GetTickCount64();
    if (sampling || stopping.load() || collectionChanging || !vendor || !leaseUntil) return 0;
    if (now >= leaseUntil) { stopWatching(); return 0; }
    sampling = true;
    try {
        Data bus(obs_data_create(), obs_data_release);
        obs_data_set_bool(bus.get(), "busOnly", true);
        const auto active = liveTargets(now);
        snapshotUi(bus.get(), active.empty() ? nullptr : &active);
        if (obs_data_get_bool(bus.get(), "ready") && !collectionChanging && !stopping.load() && vendor && leaseUntil) {
            const char *json = obs_data_get_json(bus.get());
            if (!json) throw std::runtime_error("No bus data");
            bool changed = lastBus != json;
            if (changed) { lastBus = json; ++revision; }
            // Only the counter goes on the shared vendor event channel.
            if (changed || now - lastPulse >= 1000) {
                Data hint(obs_data_create(), obs_data_release);
                obs_data_set_int(hint.get(), "revision", revision);
                if (obs_websocket_vendor_emit_event(vendor, "BusRevision", hint.get())) lastPulse = now;
                else stopWatching();
            }
        }
    } catch (...) { stopWatching(); }
    sampling = false;
    return 0;
}
static bool watchBus() {
    if (!watcher) {
        if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                                watchClass, &instance)) return false;
        WNDCLASSW wc{};
        wc.lpfnWndProc = onWatch; wc.hInstance = instance; wc.lpszClassName = watchClass;
        if (!RegisterClassW(&wc)) { instance = nullptr; return false; }
        watcher = CreateWindowExW(0, watchClass, L"", 0, 0,0,0,0, HWND_MESSAGE, nullptr, instance, nullptr);
        if (!watcher) { closeWatcher(); return false; }
    }
    if (!leaseUntil && !SetTimer(watcher, 1, 80, nullptr)) return false;
    leaseUntil = GetTickCount64() + 5000;
    return true;
}
struct SnapshotJob { obs_data_t *response; bool subscribe; Targets focus; long long key; };
static void getSnapshotUi(void *arg) {
    auto &job = *static_cast<SnapshotJob *>(arg);
    if (stopping.load() || collectionChanging) return;
    pruneSubscriptions(GetTickCount64());
    if (job.key > 0) {
        const auto match = subscriptions.find(job.key);
        if (match == subscriptions.end()) {
            obs_data_set_bool(job.response, "expired", true);
            return;
        }
        try { job.focus = match->second.names; } catch (...) { return; }
    }
    // Match the timer's field order for the single-subscriber comparison below.
    if (!job.focus.empty()) obs_data_set_bool(job.response, "busOnly", true);
    snapshotUi(job.response, job.focus.empty() ? nullptr : &job.focus);
    if (job.subscribe && !stopping.load() && !collectionChanging && obs_data_get_bool(job.response, "ready") && watchBus()) {
        try {
            if (job.focus.empty() || interests.size() + job.focus.size() > 4096) unrestrictedUntil = leaseUntil;
            else for (const auto &name : job.focus) interests[name] = leaseUntil;
            if (!job.focus.empty()) {
                if (!job.key && subscriptions.size() < 32) {
                    job.key = nextSubscription++;
                    subscriptions.emplace(job.key, Subscription{job.focus, leaseUntil});
                }
                if (job.key > 0) {
                    subscriptions.at(job.key).expires = leaseUntil;
                    // A CUT/item event already made the only hub read this exact frame.
                    // Never mask changes from another hub or a legacy subscriber.
                    const auto now = GetTickCount64();
                    if (subscriptions.size() == 1 && now >= unrestrictedUntil && liveTargets(now) == job.focus) {
                        const char *frame = obs_data_get_json(job.response);
                        if (frame) lastBus = frame;
                    }
                    obs_data_set_int(job.response, "watchId", job.key);
                }
            }
            obs_data_set_int(job.response, "busRevision", revision);
        } catch (...) { stopWatching(); }
    }
}
static void snapshot(obs_data_t *request, obs_data_t *response, void *) {
    if (stopping.load(std::memory_order_acquire)) {
        obs_data_set_bool(response, "ready", false); return;
    }
    // The vendor request worker waits until all borrowed frontend values have been captured.
    obs_data_set_bool(response, "busOnly", request && obs_data_get_bool(request, "busOnly"));
    SnapshotJob job{response, request && obs_data_get_bool(request, "watchBus"), {}, request ? obs_data_get_int(request, "watchId") : 0};
    if (request) {
        Array targets(obs_data_get_array(request, "targets"), obs_data_array_release);
        const auto count = targets ? obs_data_array_count(targets.get()) : 0;
        if (count > 512) return;
        try {
            for (size_t i = 0; i < count; ++i) {
                Data item(obs_data_array_item(targets.get(), i), obs_data_release);
                const auto *name = item ? obs_data_get_string(item.get(), "name") : nullptr;
                if (!name || !*name || strlen(name) > 4096) return;
                job.focus.insert(name);
            }
        } catch (...) { return; }
    }
    obs_queue_task(OBS_TASK_UI, getSnapshotUi, &job, true);
}
static void frontendEvent(enum obs_frontend_event event, void *) {
    if (event == OBS_FRONTEND_EVENT_EXIT) {
        // Provider/API is still alive at this event, unlike obs_module_unload.
        stopping.store(true, std::memory_order_release);
        frontendExitSeen = true;
        closeWatcher();
        if (vendor) obs_websocket_vendor_unregister_request(vendor, "GetSnapshot");
        vendor = nullptr;
        _ph = nullptr;
        blog(LOG_INFO, "[OBS Tally Bridge] Shutdown gate closed; request unregistered before provider unload");
        return;
    }
    if (event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CHANGING || event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CLEANUP) { collectionChanging = true; stopWatching(); }
    if (event == OBS_FRONTEND_EVENT_SCENE_COLLECTION_CHANGED || event == OBS_FRONTEND_EVENT_FINISHED_LOADING) collectionChanging = false;
}
bool obs_module_load() { stopping.store(false); frontendExitSeen = false; obs_frontend_add_event_callback(frontendEvent, nullptr); return true; }
void obs_module_post_load() {
    vendor = obs_websocket_register_vendor("sunjooan-tally");
    if (!vendor || !obs_websocket_vendor_register_request(vendor, "GetSnapshot", snapshot, nullptr)) {
        blog(LOG_WARNING, "[OBS Tally Bridge] Vendor API unavailable"); return;
    }
    blog(LOG_INFO, "[OBS Tally Bridge] SunjooAn · " TALLY_VERSION);
}
void obs_module_unload() {
    stopping.store(true, std::memory_order_release);
    // Never call the cached vendor proc handler here: provider unload order is unspecified.
    vendor = nullptr; _ph = nullptr;
    if (!frontendExitSeen) { closeWatcher(); obs_frontend_remove_event_callback(frontendEvent, nullptr); }
}
