/**
 * TrguiNG - next gen remote GUI for transmission torrent daemon
 * Copyright (C) 2023  qu1ck (mail at qu1ck.org)
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published
 * by the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU Affero General Public License for more details.
 *
 * You should have received a copy of the GNU Affero General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

import { hashQueryKey, QueryClient, useMutation, useQuery } from "@tanstack/react-query";
import type { CachedFileTree } from "cachedfiletree";
import { ConfigContext, isDiffPollingEnabled, ServerConfigContext } from "config";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { SessionInfo, TorrentActionMethodsType, TorrentAddParams, TransmissionClient } from "rpc/client";
import { useTransmissionClient } from "rpc/client";
import type { Torrent, TorrentBase } from "rpc/torrent";
import { processTorrent } from "rpc/torrent";
import { getTorrentRelations } from "torrentRelations";
import type { TorrentMutableFieldsType, TorrentFieldsType, TorrentAllFieldsType } from "rpc/transmission";
const { TAURI, appWindow } = await import(/* webpackChunkName: "taurishim" */"taurishim");

export const queryClient = new QueryClient();

const TorrentKeys = {
    all: (server: string) => [server, "torrent"] as const,
    listAll: (server: string, fields: TorrentFieldsType[]) =>
        [...TorrentKeys.all(server), "list", { fields }] as const,
    details: (server: string, torrentId: number) =>
        [...TorrentKeys.all(server), { torrentId }] as const,
};

const SessionKeys = {
    all: (server: string) => [server, "session"] as const,
    full: (server: string) => [...SessionKeys.all(server), "full"] as const,
};

const SessionStatsKeys = {
    all: (server: string) => [server, "sessionStats"] as const,
};

const BandwidthGroupKeys = {
    all: (server: string) => [server, "bandwidth-group"] as const,
};

function useIgnoredTrackerPrefixesRe() {
    const config = useContext(ConfigContext);
    return useMemo(() => new RegExp(`^(?<prefix>(${config.values.interface.ignoredTrackerPrefixes.join("|")})\\d*)\\.[^.]+\\.[^.]+$`, "i"),
        [config.values.interface.ignoredTrackerPrefixes]);
}

export function useTorrentList(enabled: boolean, fields: TorrentFieldsType[]) {
    const serverConfig = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    const [minimized, setMinimized] = useState(false);

    useEffect(() => {
        if (TAURI) {
            const unlisten1 = appWindow.listen(
                "window-hidden", () => { setMinimized(true); });
            const unlisten2 = appWindow.listen(
                "window-shown", () => { setMinimized(false); });

            return () => {
                unlisten1
                    .then((unlisten) => { unlisten(); })
                    .catch(() => { });
                unlisten2
                    .then((unlisten) => { unlisten(); })
                    .catch(() => { });
            };
        } else {
            const listener = () => {
                setMinimized(document.visibilityState === "hidden");
            };

            document.addEventListener("visibilitychange", listener);

            return () => {
                document.removeEventListener("visibilitychange", listener);
            };
        }
    }, []);

    const refetchInterval = 1000 * (minimized
        ? serverConfig.intervals.torrentsMinimized
        : serverConfig.intervals.torrents);

    const prefixesRe = useIgnoredTrackerPrefixesRe();

    return useQuery({
        queryKey: TorrentKeys.listAll(serverConfig.name, fields),
        refetchInterval,
        refetchIntervalInBackground: true,
        staleTime: 1000,
        cacheTime: 5 * 60 * 1000,
        enabled,
        queryFn: useCallback(async () => {
            const rpcVersion = client.sessionInfo["rpc-version"] as number ?? 0;
            const prev = queryClient.getQueryData<Torrent[]>(TorrentKeys.listAll(serverConfig.name, fields));
            const processRow = (torrent: TorrentBase) => processTorrent(torrent, false, prefixesRe, client);

            // Diff polling fetches only torrents updated in the last minute
            // ("recently-active" ids) plus the ids of torrents removed in the
            // last minute, instead of the full torrent list. The first fetch
            // (no cached list yet) must be a full fetch.
            if (isDiffPollingEnabled(serverConfig.diffPolling, rpcVersion) && prev !== undefined) {
                // The session id changes when the daemon restarts mid-request
                // (409 retry): the diff response would then be merged against
                // a stale base, so fall through to a full fetch instead.
                const sessionId = client.headers["X-Transmission-Session-Id"];
                const [changed, removed] = await client.getTorrents(fields, true);

                if (sessionId === client.headers["X-Transmission-Session-Id"]) {
                    if (changed.length === 0 && (removed?.length ?? 0) === 0) {
                        return prev;
                    }

                    const processed = await Promise.all(changed.map(processRow));

                    const merged = new Map<number, Torrent>();
                    const removedIds = new Set(removed ?? []);

                    for (const t of prev) {
                        if (!removedIds.has(t.id)) merged.set(t.id, t);
                    }
                    for (const t of processed) {
                        merged.set(t.id, t);
                    }

                    return [...merged.values()];
                }
            }

            const [torrents] = await client.getTorrents(fields);
            return await Promise.all(torrents.map(processRow));
        }, [client, fields, prefixesRe, serverConfig.name, serverConfig.diffPolling]),
    });
}

type RelationEntry = [id: number, name: string, downloadDir: string, pieceCount: number];

export function useTorrentRelations(enabled: boolean, torrents?: Torrent[]) {
    const server = useContext(ServerConfigContext);
    const client = useTransmissionClient();
    // Speed and progress updates do not change the file paths. Reuse the last
    // snapshot so React Query need not serialize thousands of entries again.
    const previous = useRef<RelationEntry[]>();
    const snapshot = useMemo(() => {
        if (!enabled) return null;
        if (!torrents) return "remove";
        const last = previous.current;
        if (last?.length === torrents.length && torrents.every((torrent, i) => {
            const [id, name, dir, pieces] = last[i];
            return torrent.id === id && torrent.name === name && torrent.downloadDir === dir && torrent.pieceCount === pieces;
        })) return last;
        return torrents.map<RelationEntry>((t) => [t.id, t.name, t.downloadDir, t.pieceCount]);
    }, [enabled, torrents]);
    useEffect(() => {
        previous.current = Array.isArray(snapshot) ? snapshot : undefined;
    }, [snapshot]);
    const queryKey = useMemo(() => [server.name, "relations", snapshot], [server.name, snapshot]);
    const queryHash = useMemo(() => hashQueryKey(queryKey), [queryKey]);

    return useQuery({
        queryKey,
        queryHash,
        enabled,
        cacheTime: 0,
        keepPreviousData: enabled && torrents !== undefined,
        retry: false,
        refetchOnWindowFocus: false,
        queryFn: async ({ signal }) => {
            const [data] = await client.getTorrents(["id", "name", "status", "downloadDir", "files"], false, undefined, signal);
            return getTorrentRelations(data);
        },
    });
}

export function useTorrentTrackers(selected: Set<number>, rpcVersion: number) {
    const server = useContext(ServerConfigContext);
    const client = useTransmissionClient();
    const ids = Array.from(selected);
    const field = rpcVersion >= 17 ? "trackerList" : "trackerStats";

    return useQuery({
        queryKey: [...TorrentKeys.all(server.name), field, ids],
        enabled: ids.length > 0,
        cacheTime: 0,
        retry: false,
        refetchOnWindowFocus: false,
        queryFn: async () => {
            const [torrents] = await client.getTorrents(["id", "name", "status", field], false, ids);
            return torrents;
        },
    });
}

export function useTorrentDetails(torrentId: number, enabled: boolean, lookupIps: boolean, disableRefetch?: boolean) {
    const serverConfig = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    const prefixesRe = useIgnoredTrackerPrefixesRe();

    return useQuery({
        queryKey: TorrentKeys.details(serverConfig.name, torrentId),
        refetchInterval: disableRefetch === true ? false : 1000 * serverConfig.intervals.details,
        staleTime: 1000 * 5,
        enabled,
        queryFn: useCallback(async () => {
            return await processTorrent(await client.getTorrentDetails(torrentId), TAURI && lookupIps, prefixesRe, client);
        }, [client, torrentId, lookupIps, prefixesRe]),
    });
}

export interface TorrentMutationVariables {
    torrentIds: number[],
    fields: Partial<Record<TorrentMutableFieldsType, unknown>>,
}

function updateCachedTorrentFields(
    serverName: string,
    torrentIds: number[],
    fields: Partial<Record<TorrentMutableFieldsType | TorrentAllFieldsType, unknown>>,
) {
    const ids = new Set(torrentIds);
    queryClient.setQueriesData(
        {
            predicate: (query) => {
                const key = query.queryKey;
                return key.length === 4
                    && key[0] === serverName
                    && key[1] === "torrent"
                    && key[2] === "list";
            },
        },
        (data: Torrent[] | undefined) => {
            if (data === undefined) return undefined;
            return data.map((t) => {
                if (!ids.has(t.id)) return t;
                return { ...t, ...fields };
            });
        },
    );
    queryClient.setQueriesData(
        {
            type: "active",
            predicate: (query) => {
                const key = query.queryKey;
                return key.length === 3
                    && key[0] === serverName
                    && key[1] === "torrent"
                    && ids.has((key[2] as { torrentId: number }).torrentId);
            },
        },
        (t: Torrent | undefined) => t === undefined ? undefined : { ...t, ...fields },
    );
}

export function useMutateTorrent() {
    const serverConfig = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    return useMutation({
        mutationFn: async (updates: TorrentMutationVariables | TorrentMutationVariables[]) => {
            for (const { torrentIds, fields } of Array.isArray(updates) ? updates : [updates]) {
                await client.setTorrents(torrentIds, fields);
            }
        },
        onSettled: (_, error, updates) => {
            // Refresh a batch once, including any groups applied before a failure.
            if (!Array.isArray(updates)) {
                if (error != null) return;
                updateCachedTorrentFields(serverConfig.name, updates.torrentIds, updates.fields);
            }
            void queryClient.invalidateQueries(TorrentKeys.all(serverConfig.name));
        },
    });
}

export function useReplaceTrackerHosts() {
    const server = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    return useMutation({
        mutationFn: async (groups: Map<string, number[]>) => {
            let failed = 0;
            for (const [trackerList, ids] of groups) {
                try {
                    await client.setTorrents(ids, { trackerList });
                } catch {
                    failed += ids.length;
                }
            }
            return failed;
        },
        onSettled: () => {
            void queryClient.invalidateQueries(TorrentKeys.all(server.name));
        },
    });
}

export interface TorrentPathMutationVariables {
    client?: TransmissionClient,
    torrentId: number,
    path: string,
    name: string,
}

export function useMutateTorrentPath() {
    const serverConfig = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    return useMutation({
        mutationFn: async ({ client: queryClient, torrentId, path, name }: TorrentPathMutationVariables) => {
            await (queryClient ?? client).torrentRenamePath(torrentId, path, name);
        },
        onSuccess: (_, { torrentId, path, name }: TorrentPathMutationVariables) => {
            if (path.includes("/")) {
                void queryClient.invalidateQueries(TorrentKeys.details(serverConfig.name, torrentId));
                void queryClient.invalidateQueries([serverConfig.name, "relations"]);
            } else {
                updateCachedTorrentFields(serverConfig.name, [torrentId], { name });
                void queryClient.invalidateQueries(TorrentKeys.all(serverConfig.name));
            }
        },
    });
}

function useInvalidatingTorrentAction<ActionParams>(mutationFn: (params: ActionParams) => Promise<void>) {
    const serverConfig = useContext(ServerConfigContext);

    return useMutation({
        mutationFn,
        onSuccess: () => {
            void queryClient.invalidateQueries(TorrentKeys.all(serverConfig.name));
        },
    }).mutate;
}

interface AddTarget {
    client: TransmissionClient,
    serverName: string,
}

export interface TorrentAddQueryParams extends TorrentAddParams, AddTarget {
    canRename: boolean,
    name?: string,
    filePath?: string,
}

export function useAddTorrent(onSuccess: (response: unknown, vars: TorrentAddQueryParams) => void, onError: (e: Error) => void) {
    return useMutation({
        mutationFn: async (params: TorrentAddQueryParams) => {
            return await params.client.torrentAdd(params);
        },
        onSuccess: (response: unknown, vars: TorrentAddQueryParams) => {
            onSuccess(response, vars);
            void queryClient.invalidateQueries(TorrentKeys.all(vars.serverName));
        },
        onError,
    });
}

export function useRemoveTorrents() {
    const client = useTransmissionClient();
    const server = useContext(ServerConfigContext);

    return useMutation({
        mutationFn: async ({ keepData, deleteData }: { keepData: number[], deleteData: number[] }) => {
            if (keepData.length > 0) await client.torrentRemove(keepData, false);
            if (deleteData.length > 0) await client.torrentRemove(deleteData, true);
        },
        onSettled: () => {
            void queryClient.invalidateQueries([...TorrentKeys.all(server.name), "list"]);
        },
    }).mutate;
}

export function useTorrentAction() {
    const client = useTransmissionClient();

    return useInvalidatingTorrentAction(
        async ({ method, torrentIds }: { method: TorrentActionMethodsType, torrentIds: number[] }) => {
            await client.torrentAction(method, torrentIds);
        });
}

export function useTorrentChangeDirectory() {
    const client = useTransmissionClient();

    return useInvalidatingTorrentAction(
        async ({ torrentIds, location, move }: { torrentIds: number[], location: string, move: boolean }) => {
            await client.torrentMove(torrentIds, location, move);
        });
}

export function useTorrentAddTrackers() {
    return useMutation({
        mutationFn: async ({ client, torrentId, trackers }: AddTarget & { torrentId: number, trackers: string[] }) => {
            await client.addTrackers(torrentId, trackers);
        },
        onSuccess: (_, { serverName }) => {
            void queryClient.invalidateQueries(TorrentKeys.all(serverName));
        },
    });
}

export function useSession(enabled: boolean) {
    const serverConfig = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    return useQuery({
        queryKey: SessionKeys.all(serverConfig.name),
        refetchInterval: 1000 * serverConfig.intervals.session,
        staleTime: 1000 * 60,
        enabled,
        queryFn: useCallback(async () => {
            return await client.getSession();
        }, [client]),
    });
}

export function useFreeSpace(session: SessionInfo | undefined, enabled: boolean, directory?: string) {
    const server = useContext(ServerConfigContext);
    const client = useTransmissionClient();
    const defaultPath = session?.["download-dir"] as string ?? "";
    const path = directory ?? defaultPath;
    const { data, isFetching } = useQuery({
        queryKey: [...SessionKeys.all(server.name), "free-space", path],
        enabled: enabled && path !== "" && (session?.["rpc-version"] as number) >= 15,
        refetchInterval: directory === undefined ? 1000 * server.intervals.session : false,
        queryFn: async () => await client.getFreeSpace(path).catch(() => null),
    });

    const bytes = data ?? (path === defaultPath ? session?.["download-dir-free-space"] : undefined);
    return {
        bytes: typeof bytes === "number" && bytes >= 0 ? bytes : undefined,
        loading: isFetching,
        unavailable: data === null,
    };
}

export function useSessionFull(enabled: boolean) {
    const serverConfig = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    return useQuery({
        queryKey: SessionKeys.full(serverConfig.name),
        staleTime: 1000 * 60,
        enabled,
        queryFn: useCallback(async () => {
            return await client.getSessionFull();
        }, [client]),
    });
}

export function useMutateSession() {
    const serverConfig = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    return useMutation({
        mutationFn: async (session: SessionInfo) => {
            await client.setSession(session);
        },
        onSuccess: () => {
            void queryClient.invalidateQueries(SessionKeys.all(serverConfig.name));
        },
    });
}

export function useSessionStats(enabled: boolean) {
    const serverConfig = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    return useQuery({
        queryKey: SessionStatsKeys.all(serverConfig.name),
        refetchInterval: 1000 * serverConfig.intervals.session,
        staleTime: 1000 * 60,
        enabled,
        queryFn: useCallback(async () => {
            return await client.getSessionStats();
        }, [client]),
    });
}

export function useTestPort(enabled: boolean) {
    const serverConfig = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    return useQuery({
        queryKey: [serverConfig.name, "test-port"],
        staleTime: 1,
        enabled,
        queryFn: useCallback(async () => {
            return await client.testPort();
        }, [client]),
    });
}

export function useUpdateBlocklist() {
    const serverConfig = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    return useMutation<number, Error>({
        mutationFn: async () => {
            return await client.updateBlocklist();
        },
        onSuccess: () => {
            void queryClient.refetchQueries(SessionKeys.full(serverConfig.name));
        },
    });
}

export function useBandwidthGroups(enabled: boolean) {
    const serverConfig = useContext(ServerConfigContext);
    const client = useTransmissionClient();

    return useQuery({
        queryKey: BandwidthGroupKeys.all(serverConfig.name),
        staleTime: 1000 * 60,
        enabled,
        queryFn: useCallback(async () => {
            return await client.getBandwidthGroups();
        }, [client]),
    });
}

export function useFileTree(name: string, fileTree: CachedFileTree) {
    const config = useContext(ConfigContext);

    const initialData = useMemo(
        () => fileTree.getView(config.values.interface.flatFileTree),
        [fileTree, config]);

    return useQuery({
        queryKey: [name],
        initialData,
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        queryFn: () => fileTree.getView(config.values.interface.flatFileTree),
    });
}

export function refreshFileTree(name: string) {
    void queryClient.refetchQueries({ queryKey: [name] });
}

export function useIpLookup(ip: string) {
    const client = useTransmissionClient();

    return useQuery({
        queryKey: ["ips", ip],
        staleTime: Infinity,
        cacheTime: 10 * 60 * 1000,
        queryFn: async () => {
            return await client.ipsBatcher.fetch(ip);
        },
    });
}
