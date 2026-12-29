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

import { Box, Flex, Loader, Overlay, Title } from "@mantine/core";
import classes from "./server.module.css";
import React, { useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { SplitType } from "../config";
import { ConfigContext, ServerConfigContext } from "../config";
import type { ServerTorrentData, Torrent, TrackerStats } from "../rpc/torrent";
import { ServerRpcVersionContext, ServerSelectedTorrentsContext, ServerTorrentDataContext, trackerHost } from "../rpc/torrent";
import { MemoizedDetails } from "./details";
import type { TorrentFilter } from "./filters";
import { DefaultFilter, Filters, hasTorrentError, isTrackerFilter } from "./filters";
import { Statusbar } from "./statusbar";
import { TorrentTable, useInitialTorrentRequiredFields } from "./tables/torrenttable";
import { MemoizedToolbar } from "./toolbar";
import { useSession, useTorrentList, useTorrentRelations } from "queries";
import { RelatedTorrentsModal } from "./modals/related";
import type { TorrentFieldsType } from "rpc/transmission";
import type { ModalCallbacks } from "./modals/servermodals";
import { MemoizedServerModals } from "./modals/servermodals";
import { useAppHotkeys, useHotkeysContext } from "hotkeys";
import { SplitLayout } from "./splitlayout";
import { useDisclosure } from "@mantine/hooks";
import type { ServerTabsRef } from "./servertabs";
import { useTranslation } from "react-i18next";

function currentFiltersReducer(
    oldFilters: TorrentFilter[],
    action: { verb: "set" | "toggle", filter: TorrentFilter },
) {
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
        action: { verb: "add" | "set" | "toggle" | "filter", ids: string[] },
    ) => {
        let result = new Set(selected);
        const ids = action.ids.map((t) => +t);
        if (action.verb === "set") {
            result.clear();
            for (const id of ids) result.add(id);
        } else if (action.verb === "add") {
            for (const id of ids) result.add(id);
        } else if (action.verb === "filter") {
            result = new Set(Array.from(result).filter((t) => ids.includes(t)));
            if (result.size === selected.size) result = selected;
        } else if (action.verb === "toggle") {
            for (const id of ids) {
                if (!result.delete(id)) result.add(id);
            }
        }

        if (action.verb !== "filter") hk.handlers.selectAll = () => {
            selectAll.current?.();
        };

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
    const [searchTerms, setSearchTerms] = useState<string[]>([]);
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
            } else if (term.startsWith("tracker:") || term.startsWith("tracker=")) {
                const domain = term.slice(8);
                if (!t.trackerStats.some((tracker: TrackerStats) => trackerHost(tracker).toLowerCase().includes(domain))) return false;
            } else if (term.startsWith("error:") || term.startsWith("error=")) {
                if (!hasTorrentError(t)) return false;
                const message = t.cachedError || t.errorString as string;
                if (!message.toLowerCase().includes(term.slice(6))) return false;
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
    const [relationId, showRelations] = useState<number>();
    const showCounts = (config.getTableColumnVisibility("torrents").relatedCount ?? true)
        || showRelationFilters || currentFilters.some((filter) => filter.id.startsWith("relation-"));
    const { data: relations, isError: relationsError, isLoading: checking } = useTorrentRelations(
        list !== undefined && (showCounts || relationId !== undefined), list);
    const torrents = useMemo(() => {
        if (!showCounts || relations === undefined) return list;
        return list?.map((torrent) => {
            const relation = relations.byId.get(torrent.id);
            if (relation === undefined || (relations.incomplete && relation.sharedFiles.size === 0)) return torrent;
            return { ...torrent, relatedCount: relation.sharedFiles.size + 1 };
        });
    }, [list, relations, showCounts]);

    const [currentTorrent, setCurrentTorrentInt] = useState<number>();
    const setCurrentTorrent = useCallback(
        (id: string) => { setCurrentTorrentInt(+id); },
        [setCurrentTorrentInt]);

    const { selectedTorrents, selectedReducer, selectAll } = useSelected();

    // Keep the other sites available when selecting or switching the primary tracker.
    const [trackerTorrents, filteredTorrents] = useMemo(() => {
        const tracker = currentFilters.find(isTrackerFilter);
        const base = currentFilters.filter((f) => f !== tracker);
        const matches = torrents?.filter((t) => base.every((f) => f.filter(t)) && searchFilter(t)) ?? [];
        return [matches, tracker === undefined ? matches : matches.filter(tracker.filter)];
    }, [torrents, currentFilters, searchFilter]);

    useEffect(() => {
        if ((torrents?.findIndex((t) => t.id === currentTorrent) ?? -1) === -1) setCurrentTorrentInt(undefined);

        const ids: string[] = filteredTorrents.map((t) => t.id);
        selectedReducer({ verb: "filter", ids });
    }, [torrents, filteredTorrents, currentTorrent, selectedReducer]);

    const selectAllFiltered = useCallback(() => {
        const ids = filteredTorrents.map((t) => t.id);
        selectedReducer({ verb: "set", ids });
    }, [filteredTorrents, selectedReducer]);
    selectAll.current = selectAllFiltered;

    const [scrollToRow, setScrollToRow] = useState<{ id: string }>();

    useEffect(() => {
        if (currentTorrent !== undefined) setScrollToRow({ id: `${currentTorrent}` });
    }, [currentFilters, currentTorrent]);

    const modals = useRef<ModalCallbacks>(null);

    const rpcVersion = session?.["rpc-version"] as number ?? 0;

    const overlayVisible = sessionIsError || sessionIsLoading || rpcVersion < 14;

    const serverData = useMemo(() => ({
        torrents: torrents ?? [],
        current: currentTorrent,
        showRelations,
        relationsIncomplete: relations?.incomplete,
    }), [torrents, currentTorrent, relations?.incomplete]);

    const locateTorrent = (torrent: Torrent) => {
        if (!currentFilters.every((f) => f.filter(torrent))) {
            setCurrentFilters({ verb: "set", filter: { id: "", filter: DefaultFilter } });
        }
        if (!searchFilter(torrent)) {
            if (searchRef.current != null) searchRef.current.value = "";
            setSearchTerms([]);
        }
        setCurrentTorrentInt(torrent.id);
        selectedReducer({ verb: "set", ids: [String(torrent.id)] });
        showRelations(undefined);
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
            {relationId !== undefined && <RelatedTorrentsModal
                torrentId={relationId}
                relations={relations}
                checking={checking}
                locate={locateTorrent}
                close={() => { showRelations(undefined); }}
            />}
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
                    setSearchTerms={setSearchTerms}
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
                            setCurrentFilters={setCurrentFilters}
                            selectAll={selectAllFiltered}
                            onShowRelations={setShowRelationFilters}
                            relationsError={relationsError}
                            relationsIncomplete={relations?.incomplete}
                        />
                    </div>
                    : undefined}
                right={
                    <TorrentTable
                        modals={modals}
                        torrents={filteredTorrents}
                        setCurrentTorrent={setCurrentTorrent}
                        selectedTorrents={selectedTorrents}
                        selectedReducer={selectedReducer}
                        onColumnVisibilityChange={setTableRequiredFields}
                        scrollToRow={scrollToRow}
                    />
                }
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
