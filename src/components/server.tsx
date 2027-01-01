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

import { Box, Flex, Loader, Overlay, Text, Title } from "@mantine/core";
import debounce from "lodash-es/debounce";
import classes from "./server.module.css";
import React, { useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { SplitType } from "../config";
import { ConfigContext, ServerConfigContext } from "../config";
import type { ServerTorrentData, Torrent } from "../rpc/torrent";
import { ServerRpcVersionContext, ServerSelectedTorrentsContext, ServerTorrentDataContext } from "../rpc/torrent";
import { MemoizedDetails } from "./details";
import type { FilterAction, TorrentFilter } from "./filters";
import { DefaultFilter, Filters, isTrackerFilter, RelationHeader } from "./filters";
import { Statusbar } from "./statusbar";
import { TorrentTable, useInitialTorrentRequiredFields } from "./tables/torrenttable";
import { MemoizedToolbar } from "./toolbar";
import { useSession, useTorrentList, useTorrentRelations } from "queries";
import type { TorrentFieldsType } from "rpc/transmission";
import type { ModalCallbacks } from "./modals/servermodals";
import { MemoizedServerModals } from "./modals/servermodals";
import { useAppHotkeys, useHotkeysContext } from "hotkeys";
import { SplitLayout } from "./splitlayout";
import { useDisclosure } from "@mantine/hooks";
import type { ServerTabsRef } from "./servertabs";
import { useTranslation } from "react-i18next";

interface RelationView {
    sourceId: number,
    originId: number,
    filters: TorrentFilter[],
    search: string,
}

function currentFiltersReducer(
    oldFilters: TorrentFilter[],
    action: FilterAction | { verb: "restore", filters: TorrentFilter[] },
) {
    if (action.verb === "restore") return action.filters;
    if (isTrackerFilter(action.filter)) {
        const base = oldFilters.filter((f) => !isTrackerFilter(f));
        if (action.verb === "toggle" && oldFilters.some((f) => f.id === action.filter.id)) return base;
        return [...base, action.filter];
    }
    if (action.verb === "set") return [action.filter];
    const newFilters = oldFilters.filter((filter) => filter.id !== action.filter.id);
    if (newFilters.length === oldFilters.length) {
        newFilters.push(action.filter);
    }
    return newFilters;
}

function useSelected() {
    const hk = useHotkeysContext();
    const selectAll = useRef(() => { });

    const [selectedTorrents, selectedReducer] = useReducer((
        selected: Set<number>,
        action: { verb: "add" | "set" | "toggle", ids: string[] } | { verb: "filter", torrents: Torrent[] },
    ) => {
        if (action.verb === "filter") {
            if (selected.size === 0) return selected;
            const visible = new Set(action.torrents.map((torrent) => torrent.id as number));
            let kept = selected;
            for (const id of selected) {
                if (visible.has(id)) continue;
                if (kept === selected) kept = new Set(selected);
                kept.delete(id);
            }
            return kept;
        }

        hk.handlers.selectAll = () => selectAll.current();
        const ids = action.ids.map(Number);
        if (action.verb === "set") return new Set(ids);
        const result = new Set(selected);
        for (const id of ids) {
            if (action.verb === "toggle" && result.has(id)) result.delete(id);
            else result.add(id);
        }
        return result;
    }, new Set<number>());

    useEffect(() => {
        return () => {
            hk.handlers.selectAll = () => { };
        };
    }, [hk]);

    return { selectedTorrents, selectedReducer, selectAll };
}

interface ServerContextProps extends React.PropsWithChildren {
    data: ServerTorrentData,
    selected: Set<number>,
    rpc: number,
}

function ServerContext(props: ServerContextProps) {
    return <ServerTorrentDataContext.Provider value={props.data}>
        <ServerSelectedTorrentsContext.Provider value={props.selected}>
            <ServerRpcVersionContext.Provider value={props.rpc}>
                {props.children}
            </ServerRpcVersionContext.Provider>
        </ServerSelectedTorrentsContext.Provider>
    </ServerTorrentDataContext.Provider>;
}

interface ServerProps {
    hostname: string,
    tabsRef: React.RefObject<ServerTabsRef>,
    toolbarExtra?: React.ReactNode,
    toggleTabStrip: () => void,
}

export function Server({ hostname, tabsRef, toolbarExtra, toggleTabStrip }: ServerProps) {
    const { t } = useTranslation();
    useAppHotkeys();

    const [currentFilters, setCurrentFilters] = useReducer(currentFiltersReducer, [{ id: "", filter: DefaultFilter }]);

    const searchRef = useRef<HTMLInputElement>(null);
    const [searchText, setSearchText] = useState("");
    const delayedSearch = useMemo(() => debounce(setSearchText, 500), []);
    useEffect(() => () => delayedSearch.cancel(), [delayedSearch]);
    const replaceSearch = useCallback((value: string) => {
        delayedSearch.cancel();
        if (searchRef.current != null) searchRef.current.value = value;
        setSearchText(value);
    }, [delayedSearch]);
    const onSearch = useCallback((text: string) => {
        if (text === "") replaceSearch("");
        else delayedSearch(text);
    }, [delayedSearch, replaceSearch]);
    const searchTerms = useMemo(() => searchText.split(" ").map((s) => s.trim().toLowerCase()).filter(Boolean), [searchText]);
    const searchFilter = useCallback((t: Torrent) => {
        if (searchTerms.length === 0) return true;
        const name = t.name.toLowerCase() as string;
        const path = t.downloadDir.toLowerCase() as string;
        const labels = ((t.labels ?? []).map((l: string) => l.toLowerCase()) as string[]).join(" ");
        for (const term of searchTerms) {
            if (term.startsWith("path:") || term.startsWith("path=")) {
                if (!path.includes(term.slice(5))) return false;
            } else if (term.startsWith("label:") || term.startsWith("label=")) {
                if (!labels.includes(term.slice(6))) return false;
            } else if (!name.includes(term)) return false;
        }
        return true;
    }, [searchTerms]);

    const [updates, runUpdates] = useState<boolean>(true);

    const [tableRequiredFields, setTableRequiredFields] =
        useState<TorrentFieldsType[]>(useInitialTorrentRequiredFields());

    const {
        data: session,
        isLoading: sessionIsLoading,
        isError: sessionIsError,
        error: sessionError,
    } = useSession(updates);
    const { data: list } = useTorrentList(updates, tableRequiredFields);
    const config = useContext(ConfigContext);
    const [showRelationFilters, setShowRelationFilters] = useState(false);
    const [view, setView] = useState<RelationView>();
    const showCounts = view !== undefined || (config.getTableColumnVisibility("torrents").relatedCount ?? true)
        || showRelationFilters || currentFilters.some((filter) => filter.id.startsWith("relation-"));
    const { data: relations, isError: relationsError, isLoading: checking } = useTorrentRelations(
        list !== undefined && showCounts, list);
    const withRelatedCount = useMemo(() => {
        if (relations === undefined) return undefined;
        // React Query preserves unchanged torrent objects across polls.
        const rows = new WeakMap<Torrent, Torrent>();
        return (torrent: Torrent) => {
            const cached = rows.get(torrent);
            if (cached) return cached;
            const relation = relations.byId.get(torrent.id);
            if (relation === undefined || (relations.incomplete && relation.sharedFiles.size === 0)) return torrent;
            const row = { ...torrent, relatedCount: relation.sharedFiles.size + 1 };
            rows.set(torrent, row);
            return row;
        };
    }, [relations]);
    const torrents = useMemo(() => showCounts && withRelatedCount ? list?.map(withRelatedCount) : list,
        [list, showCounts, withRelatedCount]);

    const [currentTorrent, setCurrentTorrentInt] = useState<number>();
    const setCurrentTorrent = useCallback(
        (id: string) => { setCurrentTorrentInt(+id); },
        [setCurrentTorrentInt]);

    const { selectedTorrents, selectedReducer, selectAll } = useSelected();

    const source = view && torrents?.find((item) => item.id === view.sourceId);
    const relation = source && relations?.byId.get(source.id);
    // Limit the table and its tracker breakdown. Sidebar categories and removal still use the full server.
    const visibleScope = useMemo(() => {
        if (view === undefined) return torrents ?? [];
        if (relation === undefined || relationsError) return [];
        const matches: Torrent[] = [];
        for (const torrent of torrents ?? []) {
            const count = relation.sharedFiles.get(torrent.id);
            if (count === undefined) continue;
            const full = count === relation.fileCount && count === relations?.byId.get(torrent.id)?.fileCount;
            matches.push({ ...torrent, overlap: full ? "full" : "partial", sharedFileCount: count });
        }
        return matches;
    }, [view, torrents, relation, relations, relationsError]);

    // Keep the other sites available when selecting or switching the primary tracker.
    const [trackerTorrents, filteredTorrents] = useMemo(() => {
        const tracker = currentFilters.find(isTrackerFilter);
        const base = currentFilters.filter((f) => f !== tracker && f.filter !== DefaultFilter);
        const matches = base.length === 0 && searchTerms.length === 0
            ? visibleScope
            : visibleScope.filter((t) => base.every((f) => f.filter(t)) && searchFilter(t));
        return [matches, tracker === undefined ? matches : matches.filter(tracker.filter)];
    }, [visibleScope, currentFilters, searchTerms, searchFilter]);

    useEffect(() => {
        if (currentTorrent !== undefined && !filteredTorrents.some((t) => t.id === currentTorrent)) {
            setCurrentTorrentInt(undefined);
        }
    }, [filteredTorrents, currentTorrent]);

    useEffect(() => {
        selectedReducer({ verb: "filter", torrents: filteredTorrents });
    }, [filteredTorrents, selectedReducer]);

    selectAll.current = () => {
        const ids = filteredTorrents.map((t) => t.id);
        selectedReducer({ verb: "set", ids });
    };
    const selectAllFiltered = useCallback(() => selectAll.current(), [selectAll]);

    const mainListPosition = useRef<ScrollToOptions>({});

    const modals = useRef<ModalCallbacks>(null);

    const rpcVersion = session?.["rpc-version"] as number ?? 0;

    const overlayVisible = sessionIsError || sessionIsLoading || rpcVersion < 14;

    const clearSelection = useCallback(() => {
        setCurrentTorrentInt(undefined);
        selectedReducer({ verb: "set", ids: [] });
    }, [selectedReducer]);

    const showRelations = useCallback((id: number) => {
        const search = searchRef.current?.value ?? "";
        setView((previous) => previous === undefined
            ? { sourceId: id, originId: id, filters: currentFilters, search }
            : { ...previous, sourceId: id });
        setCurrentFilters({ verb: "set", filter: { id: "", filter: DefaultFilter } });
        replaceSearch("");
        clearSelection();
    }, [currentFilters, replaceSearch, clearSelection]);

    const serverData = useMemo(() => ({
        torrents: torrents ?? [],
        current: currentTorrent,
        showRelations,
        relationsIncomplete: relations?.incomplete,
    }), [torrents, currentTorrent, showRelations, relations?.incomplete]);

    const leaveRelations = () => {
        if (view === undefined) return;
        setView(undefined);
        const id = view.originId;
        setCurrentFilters({ verb: "restore", filters: view.filters });
        replaceSearch(view.search);
        const exists = torrents?.some((torrent) => torrent.id === id);
        setCurrentTorrentInt(exists ? id : undefined);
        selectedReducer({ verb: "set", ids: exists ? [String(id)] : [] });
    };

    const onSidebarFilter = useCallback((action: FilterAction) => {
        if (view && action.filter.id !== "" && !isTrackerFilter(action.filter)) {
            setView(undefined);
            mainListPosition.current = {};
            replaceSearch("");
            clearSelection();
            setCurrentFilters({ verb: "set", filter: action.filter });
        } else {
            setCurrentFilters(action);
        }
    }, [view, replaceSearch, clearSelection]);

    const relationMessage = () => {
        if (list === undefined || checking) return t("relations.checking");
        if (source === undefined) return t("relations.missing");
        if (relation === undefined || relationsError) return t("relations.unavailable");
        if (visibleScope.length === 0) return relations?.incomplete ? t("relations.unavailable") : t("relations.none");
        return t("relations.noMatches");
    };

    const serverConfig = useContext(ServerConfigContext);

    const [showFiltersPanel, { toggle: toggleFiltersPanel }] = useDisclosure(config.values.interface.showFiltersPanel);
    const [showDetailsPanel, { toggle: toggleDetailsPanel }] = useDisclosure(config.values.interface.showDetailsPanel);
    const [mainSplit, toggleMainSplit] = useReducer((layout: SplitType): SplitType => {
        if (layout === "vertical") return "horizontal";
        return layout === "horizontal" ? "sidebar" : "vertical";
    }, config.values.interface.mainSplit);

    useEffect(() => {
        config.values.interface.showFiltersPanel = showFiltersPanel;
        config.values.interface.showDetailsPanel = showDetailsPanel;
        config.values.interface.mainSplit = mainSplit;
    }, [config, showFiltersPanel, showDetailsPanel, mainSplit]);

    return <ServerContext data={serverData} selected={selectedTorrents} rpc={rpcVersion}>
        <Flex direction="column" className={classes.serverContainer}>
            <MemoizedServerModals ref={modals} {...{ runUpdates, tabsRef }} serverName={serverConfig.name} />
            {overlayVisible && <Overlay blur={10}>
                <Flex
                    align="center"
                    justify="center"
                    h="100%"
                    direction="column"
                    gap="xl"
                >
                    {sessionIsLoading
                        ? <Loader size="xl" />
                        : sessionIsError
                            ? <>
                                <Title c="red" order={1}>{t("server.error.loadSession")}</Title>
                                <Title c="red" order={3}>{(sessionError as Error).message}</Title>
                            </>
                            : session?.["rpc-version"] === undefined
                                ? <Title c="red" order={1}>{t("server.error.notDaemon")}</Title>
                                : rpcVersion < 14
                                    ? <Title c="red" order={1}>{t("server.error.versionRequired")}</Title>
                                    : <></>}
                </Flex>
            </Overlay>}
            <Box p="sm" className={classes.toolbarContainer}>
                <MemoizedToolbar
                    searchRef={searchRef}
                    onSearch={onSearch}
                    modals={modals}
                    altSpeedMode={session?.["alt-speed-enabled"] as boolean ?? false}
                    extra={toolbarExtra}
                    toggleFiltersPanel={toggleFiltersPanel}
                    toggleDetailsPanel={toggleDetailsPanel}
                    toggleMainSplit={toggleMainSplit}
                    toggleTabStrip={toggleTabStrip}
                />
            </Box>
            <SplitLayout
                key={`split-${showFiltersPanel ? "1" : "0"}-${showDetailsPanel ? "1" : "0"}-${mainSplit}`}
                mainSplit={mainSplit}
                left={showFiltersPanel
                    ? <div className="scrollable">
                        <Filters
                            torrents={torrents ?? []}
                            trackerTorrents={trackerTorrents}
                            currentFilters={currentFilters}
                            setCurrentFilters={onSidebarFilter}
                            selectAll={selectAllFiltered}
                            onShowRelations={setShowRelationFilters}
                            relationsError={relationsError}
                            relationsIncomplete={relations?.incomplete}
                        />
                    </div>
                    : undefined}
                right={<Flex
                    direction="column"
                    w="100%"
                    h="100%"
                    miw={0}
                    mih={0}
                >
                    {view && <RelationHeader
                        source={source}
                        torrents={visibleScope}
                        incomplete={relations?.incomplete}
                        currentFilters={currentFilters}
                        setCurrentFilters={setCurrentFilters}
                        onBack={leaveRelations}
                    />}
                    <TorrentTable
                        relationSourceId={view?.sourceId}
                        scrollPosition={view ? undefined : mainListPosition}
                        emptyMessage={view && filteredTorrents.length === 0
                            ? <Text c="dimmed" ta="center" mt="xl">{relationMessage()}</Text>
                            : undefined}
                        modals={modals}
                        torrents={filteredTorrents}
                        setCurrentTorrent={setCurrentTorrent}
                        selectedTorrents={selectedTorrents}
                        selectedReducer={selectedReducer}
                        onColumnVisibilityChange={setTableRequiredFields}
                        scrollToRow={currentTorrent === undefined ? undefined : { id: String(currentTorrent) }}
                    />
                </Flex>}
                bottom={showDetailsPanel
                    ? <MemoizedDetails torrentId={currentTorrent} updates={updates} />
                    : undefined}
            />
            <Box px="xs" className={classes.statusbarContainer}>
                <Statusbar {...{
                    session,
                    updates,
                    filteredTorrents,
                    selectedTorrents,
                    hostname,
                    torrents: torrents ?? [],
                    showMisc: Boolean(toolbarExtra),
                }}
                />
            </Box>
        </Flex>
    </ServerContext>;
}
