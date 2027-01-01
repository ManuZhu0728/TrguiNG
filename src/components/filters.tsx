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

import React, { useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { Torrent } from "../rpc/torrent";
import { Status } from "../rpc/transmission";
import * as Icon from "react-bootstrap-icons";
import * as StatusIcons from "./statusicons";
import type { FilterSectionName, SectionsVisibility, StatusFilterName } from "../config";
import { ConfigContext, ServerConfigContext } from "../config";
import { ActionIcon, Box, Button, Divider, Flex, Menu, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { byteRateToHumanReadableStr, bytesToHumanReadableStr, directoryForClipboard, eventHasModKey } from "trutil";
import { useContextMenu } from "./contextmenu";
import { MemoSectionsContextMenu, getSectionsMap } from "./sectionscontextmenu";
import { useTranslation } from "react-i18next";
const { copyToClipboard } = await import(/* webpackChunkName: "taurishim" */"taurishim");

export interface TorrentFilter {
    id: string,
    filter: (t: Torrent) => boolean,
}

export function isTrackerFilter(filter: TorrentFilter) {
    return filter.id.startsWith("tracker-");
}

interface NamedFilter {
    name: string,
    filter: (t: Torrent) => boolean,
    icon: React.ComponentType,
}

interface StatusFilter extends NamedFilter {
    required?: boolean,
    name: StatusFilterName,
    children?: NamedFilter[],
}

function isCompleted(t: Torrent) {
    return t.status === Status.seeding
        || (t.sizeWhenDone > 0 && Math.max(t.sizeWhenDone - t.haveValid, 0) === 0);
}

const statusFilters: StatusFilter[] = [
    {
        name: "All Torrents",
        filter: () => true,
        icon: StatusIcons.All,
        required: true,
    },
    {
        name: "Downloading",
        filter: (t: Torrent) => t.status === Status.downloading,
        icon: StatusIcons.Downloading,
    },
    {
        name: "Completed",
        filter: isCompleted,
        icon: StatusIcons.Completed,
    },
    {
        name: "Active",
        filter: (t: Torrent) => {
            return t.rateDownload > 0 || t.rateUpload > 0;
        },
        icon: StatusIcons.Active,
    },
    {
        name: "Inactive",
        filter: (t: Torrent) => {
            return t.rateDownload === 0 && t.rateUpload === 0 && t.status !== Status.stopped;
        },
        icon: StatusIcons.Inactive,
    },
    {
        name: "Running",
        filter: (t: Torrent) => t.status !== Status.stopped,
        icon: StatusIcons.Running,
    },
    {
        name: "Stopped",
        filter: (t: Torrent) => t.status === Status.stopped,
        icon: StatusIcons.Stopped,
        children: [
            {
                name: "Completed",
                filter: (t) => t.status === Status.stopped && isCompleted(t),
                icon: StatusIcons.CompletedStopped,
            },
            {
                name: "Incomplete",
                filter: (t) => t.status === Status.stopped && !isCompleted(t),
                icon: StatusIcons.Stopped,
            },
        ],
    },
    {
        name: "Error",
        filter: (t: Torrent) => t.error !== 0 || t.cachedError !== "",
        icon: StatusIcons.Error,
    },
    {
        name: "Waiting",
        filter: (t: Torrent) => [
            Status.verifying,
            Status.queuedToVerify,
            Status.queuedToDownload].includes(t.status),
        icon: StatusIcons.Waiting,
    },
    {
        name: "Magnetizing",
        filter: (t: Torrent) => t.status === Status.downloading && t.pieceCount === 0,
        icon: StatusIcons.Magnetizing,
    },
];

const relationFilters: NamedFilter[] = [
    { name: "shared", filter: (t) => (t.relatedCount ?? 0) > 1, icon: Icon.Link45deg },
    { name: "exclusive", filter: (t) => t.relatedCount === 1, icon: Icon.FileEarmark },
];

const noLabelsFilter: NamedFilter = {
    name: "<No labels>",
    filter: (t: Torrent) => t.labels?.length === 0,
    icon: StatusIcons.Label,
};

export const DefaultFilter = statusFilters[0].filter;

const overlapFilters = [
    { id: "all", filter: DefaultFilter },
    { id: "full", filter: (torrent) => torrent.overlap === "full" },
    { id: "partial", filter: (torrent) => torrent.overlap === "partial" },
] as const satisfies readonly TorrentFilter[];

interface RelationHeaderProps extends WithCurrentFilters {
    source?: Torrent,
    torrents: Torrent[],
    incomplete?: boolean,
    onBack: () => void,
}

export function RelationHeader({ source, torrents, incomplete, onBack, currentFilters, setCurrentFilters }: RelationHeaderProps) {
    const { t } = useTranslation();
    const full = useMemo(() => torrents.reduce((n, t) => n + Number(t.overlap === "full"), 0), [torrents]);
    const counts = { all: torrents.length, full, partial: torrents.length - full };
    const selected = overlapFilters.find((filter) => currentFilters.some((f) => f.id === filter.id))?.id ?? "all";
    // A refresh may remove the last match for the selected filter. Keep "All" reachable.
    const showFilters = (counts.full > 0 && counts.partial > 0) || counts[selected] === 0;
    const single = full > 0 ? "full" : "partial";
    const tracker = source?.cachedMainTracker === "<No trackers>" ? t("tables.trackers.noTrackers") : source?.cachedMainTracker;

    return <Flex
        className="relation-header"
        role="region"
        aria-label={t("relations.title")}
        align="center"
        wrap="wrap"
        gap="sm"
        px="xs"
        py="xs"
    >
        <Flex
            align="center"
            gap="sm"
            miw={0}
            style={{ flex: "1 1 14rem" }}
        >
            <Button
                size="compact-sm"
                variant="subtle"
                leftSection={<Icon.ArrowLeft />}
                title={t("relations.exit")}
                onClick={onBack}
                style={{ flexShrink: 0 }}
            >
                {t("relations.back")}
            </Button>
            {source && <>
                <Text truncate fw={500} title={source.name}>{source.name}</Text>
                <Text
                    truncate
                    c="dimmed"
                    title={tracker}
                    style={{ flexShrink: 0, maxWidth: "40%" }}
                >
                    {tracker}
                </Text>
            </>}
        </Flex>
        {incomplete && <Text c="orange" size="sm">{t("relations.incomplete")}</Text>}
        {torrents.length > 0 && (showFilters
            ? <Flex
                gap={2}
                wrap="wrap"
                role="group"
                aria-label={t("relations.overlap")}
            >
                {overlapFilters.map((filter) => <Button
                    key={filter.id}
                    size="compact-sm"
                    variant={filter.id === selected ? "light" : "subtle"}
                    color={filter.id === selected ? "indigo" : "gray"}
                    c={filter.id === selected ? undefined : "inherit"}
                    aria-pressed={filter.id === selected}
                    onClick={() => { setCurrentFilters({ verb: "set", filter }); }}
                >
                    {`${t(`relations.${filter.id}`)} (${counts[filter.id]})`}
                </Button>)}
            </Flex>
            : <Text size="sm" c="dimmed">{`${t(`relations.${single}`)} (${torrents.length})`}</Text>)}
    </Flex>;
}

export interface FilterAction {
    verb: "set" | "toggle",
    filter: TorrentFilter,
}

interface WithCurrentFilters {
    currentFilters: TorrentFilter[],
    setCurrentFilters: React.Dispatch<FilterAction>,
}

interface FiltersProps extends WithCurrentFilters {
    torrents: Torrent[],
    trackerTorrents: Torrent[],
    selectAll: () => void,
    onShowRelations: (visible: boolean) => void,
    relationsError: boolean,
    relationsIncomplete?: boolean,
}

interface CommonFilterRowProps extends WithCurrentFilters {
    id: string,
    showSizes: boolean,
    onDoubleClick?: React.MouseEventHandler,
}

interface FilterStats {
    count: number,
    size: number,
    rateUpload?: number,
}

interface FilterRowProps extends CommonFilterRowProps, FilterStats {
    filter: NamedFilter,
    label?: string,
    indented?: boolean,
}

function focusNextFilter(element: HTMLElement, next: boolean) {
    let nextElement: HTMLElement | null | undefined;
    const parent = element.parentElement as HTMLElement;
    const order = parseInt(parent.style.order);
    if (next) {
        if (element.nextElementSibling?.hasAttribute("tabIndex") === true) {
            nextElement = element.nextElementSibling as HTMLElement;
        } else {
            for (const node of parent.parentElement?.children ?? []) {
                if (parseInt((node as HTMLElement).style.order) === order + 1) {
                    nextElement = node.firstElementChild?.nextElementSibling as HTMLElement | null | undefined;
                }
            }
        }
    } else {
        if (element.previousElementSibling?.hasAttribute("tabIndex") === true) {
            nextElement = element.previousElementSibling as HTMLElement;
        } else {
            for (const node of parent.parentElement?.children ?? []) {
                if (parseInt((node as HTMLElement).style.order) === order - 1) {
                    nextElement = node.lastElementChild as HTMLElement | null | undefined;
                }
            }
        }
    }

    if (nextElement !== undefined && nextElement != null) {
        nextElement.focus();
        nextElement.click?.();
    }
}

function filterOnKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key === "ArrowDown") {
        event.stopPropagation();
        event.preventDefault();
        focusNextFilter(event.currentTarget, true);
    }
    if (event.key === "ArrowUp") {
        event.stopPropagation();
        event.preventDefault();
        focusNextFilter(event.currentTarget, false);
    }
}

const FilterRow = React.memo(function FilterRow(props: FilterRowProps) {
    return <Flex
        align="center"
        gap="sm"
        pl={props.indented === true ? "xl" : "xs"}
        pr="xs"
        tabIndex={-1}
        className={props.currentFilters.find((f) => f.id === props.id) !== undefined ? "selected" : ""}
        onClick={(event) => {
            props.setCurrentFilters({
                verb: eventHasModKey(event) ? "toggle" : "set",
                filter: { id: props.id, filter: props.filter.filter },
            });
        }}
        onDoubleClick={props.onDoubleClick}
        onKeyDown={filterOnKeyDown}
    >
        <div className="icon-container"><props.filter.icon /></div>
        <div title={props.label ?? props.filter.name} style={{ flexShrink: 1, overflow: "hidden", textOverflow: "ellipsis" }}>
            {props.label ?? props.filter.name}
        </div>
        <div style={{ flexShrink: 0 }}>{`(${props.count})`}</div>
        {(props.showSizes || props.rateUpload !== undefined) && <div className="filter-stats">
            {props.rateUpload !== undefined
                ? `↑ ${byteRateToHumanReadableStr(props.rateUpload)}`
                : `[${bytesToHumanReadableStr(props.size, 1)}]`}
        </div>}
    </Flex>;
});

const LabelFilterRow = React.memo(function LabelFilterRow(props: Omit<FilterRowProps, "filter" | "id"> & { label: string }) {
    return <FilterRow
        {...props}
        id={`label-${props.label}`}
        filter={{
            name: props.label,
            filter: (t: Torrent) => t.labels.includes(props.label),
            icon: StatusIcons.Label,
        }}
    />;
});

const TrackerFilterRow = React.memo(function TrackerFilterRow(props: Omit<FilterRowProps, "filter" | "id"> & { tracker: string }) {
    const { t } = useTranslation();
    return <FilterRow
        {...props}
        id={`tracker-${props.tracker}`}
        label={props.tracker === "<No trackers>" ? t("tables.trackers.noTrackers") : props.tracker}
        filter={{
            name: props.tracker,
            filter: (t: Torrent) => t.cachedMainTracker === props.tracker,
            icon: StatusIcons.Tracker,
        }}
    />;
});

interface DirFilterRowProps extends CommonFilterRowProps {
    dir: Directory,
    expanded: boolean,
    expandedReducer: ({ verb, value }: { verb: "add" | "remove", value: string }) => void,
}

function DirFilterRow(props: DirFilterRowProps) {
    const { t } = useTranslation();
    const config = useContext(ConfigContext);
    const filter = useCallback((t: Torrent) => {
        let path = t.downloadDir as string;
        if (!path.endsWith("/") && !path.endsWith("\\")) path = path + "/";
        if (config.values.interface.recursiveDirectories) {
            return path.startsWith(props.dir.path);
        }
        return path === props.dir.path;
    }, [props.dir.path, config.values.interface.recursiveDirectories]);

    const onExpand = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        props.expandedReducer({ verb: "add", value: props.dir.path });
    }, [props]);
    const onCollapse = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        props.expandedReducer({ verb: "remove", value: props.dir.path });
    }, [props]);

    const expandable = props.dir.subdirs.size > 0;

    const onKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
        if (expandable && !props.expanded && event.key === "ArrowRight") {
            props.expandedReducer({ verb: "add", value: props.dir.path });
        } else if (expandable && props.expanded && event.key === "ArrowLeft") {
            props.expandedReducer({ verb: "remove", value: props.dir.path });
        } else {
            filterOnKeyDown(event);
        }
    }, [expandable, props]);

    const [count, size] = useMemo(() => {
        if (config.values.interface.recursiveDirectories || props.dir.count === props.dir.recursiveCount) {
            return [
                `(${props.dir.recursiveCount})`,
                `[${bytesToHumanReadableStr(props.dir.size, 1)}]`,
            ];
        }
        return [
            `(${props.dir.count}/${props.dir.recursiveCount})`,
            `[${bytesToHumanReadableStr(props.dir.size, 1)}]`,
        ];
    }, [config.values.interface.recursiveDirectories, props.dir]);

    return (
        <Flex
            align="center"
            gap="sm"
            tabIndex={-1}
            pr="xs"
            style={{ paddingLeft: `${props.dir.level * 1.4 + 0.25}em`, cursor: "default" }}
            className={props.currentFilters.find((f) => f.id === props.id) !== undefined ? "selected" : ""}
            onClick={(event) => {
                props.setCurrentFilters({
                    verb: eventHasModKey(event) ? "toggle" : "set",
                    filter: { id: props.id, filter },
                });
            }}
            onDoubleClick={props.onDoubleClick}
            onKeyDown={onKeyDown}
        >
            <div className="icon-container" onDoubleClick={expandable ? (e) => { e.stopPropagation(); } : undefined}>
                {expandable
                    ? props.expanded
                        ? <Icon.DashSquare size="1.1rem" onClick={onCollapse} style={{ cursor: "pointer" }} />
                        : <Icon.PlusSquare size="1.1rem" onClick={onExpand} style={{ cursor: "pointer" }} />
                    : <Icon.Folder size="1.1rem" />}
            </div>
            <div style={{ flexShrink: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{props.dir.name}</div>
            <div style={{ flexShrink: 0 }}>{count}</div>
            <ActionIcon
                className="directory-copy"
                variant="transparent"
                c="inherit"
                size="xs"
                ml="auto"
                title={t("filters.copyPath")}
                onClick={(event) => {
                    event.stopPropagation();
                    copyToClipboard(directoryForClipboard(props.dir.path));
                    notifications.show({ message: t("torrents.notifications.copied"), color: "green" });
                }}
                onDoubleClick={(event) => { event.stopPropagation(); }}
            >
                <Icon.Copy />
            </ActionIcon>
            {props.showSizes && <div style={{ flexShrink: 0 }}>{size}</div>}
        </Flex>
    );
}

interface Directory {
    name: string,
    path: string,
    subdirs: Map<string, Directory>,
    count: number,
    recursiveCount: number,
    size: number,
    level: number,
}

const DefaultRoot: Directory = {
    name: "",
    path: "",
    subdirs: new Map(),
    count: 0,
    recursiveCount: 0,
    size: 0,
    level: -1,
};

function sortDirectoryEntries(torrents: Torrent[]) {
    const entries = new Map<string, { path: string, count: number, size: number, key: string }>();
    for (const torrent of torrents) {
        const path = torrent.downloadDir as string;
        const size = torrent.sizeWhenDone as number;
        // Directories appear in the order of their first sorted [path, size] entry.
        const key = [path, size].join();
        const entry = entries.get(path);
        if (entry === undefined) {
            entries.set(path, { path, count: 1, size, key });
        } else {
            entry.count++;
            entry.size += size;
            if (key < entry.key) entry.key = key;
        }
    }
    return Array.from(entries.values()).sort((a, b) => a.key < b.key ? -1 : Number(a.key > b.key));
}

function buildDirTree(entries: ReturnType<typeof sortDirectoryEntries>, compactDirectories: boolean): Directory {
    const root: Directory = { ...DefaultRoot, subdirs: new Map() };
    for (const { path, size, count } of entries) {
        let dir = root;
        let currentPath = "";
        for (const part of path.split("/")) {
            currentPath += part + "/";
            if (part === "") continue;
            let child = dir.subdirs.get(part);
            if (child === undefined) {
                child = {
                    name: part,
                    path: currentPath,
                    subdirs: new Map(),
                    count: 0,
                    recursiveCount: 0,
                    size: 0,
                    level: dir.level + 1,
                };
                dir.subdirs.set(part, child);
            }
            dir = child;
            dir.recursiveCount += count;
            dir.size += size;
        }
        dir.count += count;
    }
    return compactDirectories ? compactDirectoriesTree(root) : root;
}

function compactDirectoriesTree(root: Directory): Directory {
    const result = squashSingleChildDirectory(root);

    for (const [key, dir] of result.subdirs) {
        dir.level = result.level + 1;
        const condensedDir = compactDirectoriesTree(dir);
        result.subdirs.set(key, condensedDir);
    }

    return result;
}

function squashSingleChildDirectory(root: Directory): Directory {
    let result = root;

    if (root.subdirs.size === 1) {
        const [child] = root.subdirs.values();
        if (root.recursiveCount === child.recursiveCount) {
            child.name = root.name + "/" + child.name;
            child.level = root.level;
            result = squashSingleChildDirectory(child);
        }
    }

    return result;
}

function flattenTree(root: Directory, expandedPaths: Set<string>): Directory[] {
    const result: Directory[] = [];
    const append = (dir: Directory) => {
        dir.subdirs.forEach((d) => {
            result.push(d);
            if (expandedPaths.has(d.path)) append(d);
        });
    };
    append(root);
    return result;
}

function countMatching(torrents: Torrent[], filter: NamedFilter["filter"]) {
    let count = 0;
    let size = 0;
    for (const torrent of torrents) {
        if (!filter(torrent)) continue;
        count++;
        size += torrent.sizeWhenDone as number;
    }
    return { count, size };
}

const noMatches = { count: 0, size: 0 };

export const Filters = React.memo(function Filters({
    torrents, trackerTorrents, currentFilters, setCurrentFilters, selectAll, onShowRelations, relationsError, relationsIncomplete,
}: FiltersProps) {
    const config = useContext(ConfigContext);
    const serverConfig = useContext(ServerConfigContext);
    const { t } = useTranslation();
    const getSectionLabel = useCallback((section: string) => t(`filters.sections.${section}`), [t]);
    const statusLabel = useCallback((name: string) => t(`filters.status.${name}`), [t]);

    const [sections, setSections] = useReducer(
        (_: SectionsVisibility<FilterSectionName>, sections: SectionsVisibility<FilterSectionName>) => {
            setCurrentFilters({ verb: "set", filter: { id: "", filter: DefaultFilter } });
            return sections;
        }, config.values.interface.filterSections);
    const sectionsMap = useMemo(() => getSectionsMap(sections), [sections]);
    const showStatus = sections[sectionsMap.Status].visible;
    const showRelations = sections[sectionsMap.CrossSeed].visible;
    const showDirectories = sections[sectionsMap.Directories].visible;
    useEffect(() => {
        onShowRelations(showRelations);
        return () => onShowRelations(false);
    }, [onShowRelations, showRelations]);
    const [statusFiltersVisibility, setStatusFiltersVisibility] = useState(config.values.interface.statusFiltersVisibility);
    const [compactDirectories, setCompactDirectories] = useState(config.values.interface.compactDirectories);
    const [recursiveDirectories, setRecursiveDirectories] = useState(config.values.interface.recursiveDirectories);
    const [showSizes, setShowSizes] = useState(config.values.interface.showSizesInFilters);
    const [selectOnDoubleClick, setSelectOnDoubleClick] = useState(config.values.interface.selectFilterGroupOnDbClk);

    const [, forceRender] = useReducer((value: number) => value + 1, 0);
    const expandedReducer = useCallback<DirFilterRowProps["expandedReducer"]>(({ verb, value }) => {
        const paths = serverConfig.expandedDirFilters;
        serverConfig.expandedDirFilters = verb === "add" ? [...paths, value] : paths.filter((path) => path !== value);
        forceRender();
    }, [serverConfig]);

    const directoryEntries = useMemo(() => showDirectories ? sortDirectoryEntries(torrents) : [], [showDirectories, torrents]);
    const directoryTree = useMemo(
        () => buildDirTree(directoryEntries, compactDirectories),
        [directoryEntries, compactDirectories]);
    const expandedPaths = useMemo(() => new Set(serverConfig.expandedDirFilters), [serverConfig.expandedDirFilters]);
    const dirs = useMemo(() => flattenTree(directoryTree, expandedPaths), [directoryTree, expandedPaths]);

    const statusRows = useMemo(() => {
        if (!showStatus) return [];
        return statusFilters.flatMap((parent) => {
            if (parent.required !== true && !statusFiltersVisibility[parent.name]) return [];
            return [parent, ...(parent.children ?? [])].map((filter) => ({
                id: filter === parent ? `status-${filter.name}` : `status-${parent.name}-${filter.name}`,
                filter,
                indented: filter !== parent,
                stats: countMatching(torrents, filter.filter),
            }));
        });
    }, [showStatus, statusFiltersVisibility, torrents]);

    const relationRows = useMemo(() => showRelations && !relationsError
        ? relationFilters.map((filter) => ({ filter, stats: countMatching(torrents, filter.filter) }))
        : [], [showRelations, relationsError, torrents]);

    const { labels, noLabels } = useMemo(() => {
        const labels: Record<string, { count: number, size: number }> = {};
        const noLabels = { count: 0, size: 0 };
        config.values.interface.preconfiguredLabels.forEach((label) => {
            labels[label] = { count: 0, size: 0 };
        });

        for (const torrent of torrents) {
            if (noLabelsFilter.filter(torrent)) {
                noLabels.count++;
                noLabels.size += torrent.sizeWhenDone as number;
            }
            torrent.labels?.forEach((label: string) => {
                if (!(label in labels)) labels[label] = { count: 0, size: 0 };
                labels[label].count++;
                labels[label].size += torrent.sizeWhenDone;
            });
        }

        return { labels, noLabels };
    }, [config, torrents]);

    const activeTracker = currentFilters.find(isTrackerFilter);
    const showTrackerSpeed = currentFilters.some((filter) => filter.id === "status-Active");
    const trackers = useMemo(() => {
        const counts: Record<string, FilterStats> = Object.create(null);
        const emptyStats = () => ({ count: 0, size: 0, rateUpload: showTrackerSpeed ? 0 : undefined });
        for (const torrent of trackerTorrents) {
            const stats = counts[torrent.cachedMainTracker] ??= emptyStats();
            stats.count++;
            stats.size += torrent.sizeWhenDone;
            if (stats.rateUpload !== undefined) stats.rateUpload += torrent.rateUpload;
        }
        if (activeTracker !== undefined) {
            counts[activeTracker.id.slice("tracker-".length)] ??= emptyStats();
        }
        return counts;
    }, [trackerTorrents, activeTracker, showTrackerSpeed]);

    const errors = useMemo(() => {
        const counts: Record<string, { count: number, size: number }> = Object.create(null);
        torrents.forEach((torrent) => {
            if (torrent.cachedError !== "") {
                if (!(torrent.cachedError in counts)) counts[torrent.cachedError] = { count: 0, size: 0 };
                counts[torrent.cachedError].count += 1;
                counts[torrent.cachedError].size += torrent.sizeWhenDone;
            }
        });
        return counts;
    }, [torrents]);

    const errorNames = useMemo(() => {
        const names = new Set(Object.keys(errors));
        // Keep selected error filters visible when their last matching torrent clears.
        for (const { id } of currentFilters) {
            if (id.startsWith("error-")) names.add(id.slice("error-".length));
        }
        return Array.from(names).sort();
    }, [errors, currentFilters]);

    useEffect(() => {
        config.values.interface.filterSections = sections;
        config.values.interface.statusFiltersVisibility = statusFiltersVisibility;
        config.values.interface.compactDirectories = compactDirectories;
        config.values.interface.recursiveDirectories = recursiveDirectories;
        config.values.interface.showSizesInFilters = showSizes;
        config.values.interface.selectFilterGroupOnDbClk = selectOnDoubleClick;
    }, [config, sections, statusFiltersVisibility, compactDirectories, recursiveDirectories, showSizes, selectOnDoubleClick]);

    const [info, setInfo, handler] = useContextMenu();

    const statusFiltersItemRef = useRef<HTMLButtonElement>(null);

    const onStatusFiltersSubmenuItemClick = useCallback((index: number) => {
        const filterName = statusFilters[index].name;
        const filterId = `status-${filterName}`;
        const newStatusFiltersVisibility = { ...statusFiltersVisibility };
        newStatusFiltersVisibility[filterName] = !statusFiltersVisibility[filterName];
        setStatusFiltersVisibility(newStatusFiltersVisibility);
        for (const filter of currentFilters) {
            if (filter.id === filterId || filter.id.startsWith(`${filterId}-`)) {
                setCurrentFilters({ verb: "toggle", filter });
            }
        }
    }, [statusFiltersVisibility, currentFilters, setCurrentFilters]);

    const onCompactDirectoriesClick = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        setCompactDirectories(!compactDirectories);
    }, [compactDirectories]);

    const onRecursiveDirectoriesClick = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        setRecursiveDirectories(!recursiveDirectories);
        setCurrentFilters({ verb: "set", filter: { id: "", filter: DefaultFilter } });
    }, [recursiveDirectories, setCurrentFilters]);

    const onShowSizesClick = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        setShowSizes(!showSizes);
    }, [showSizes]);

    const onFilterDoubleClick = useCallback((event: React.MouseEvent) => {
        if (!eventHasModKey(event)) selectAll();
    }, [selectAll]);

    const rowProps = {
        currentFilters,
        setCurrentFilters,
        showSizes,
        onDoubleClick: selectOnDoubleClick ? onFilterDoubleClick : undefined,
    };

    return (
        <Flex
            direction="column"
            onContextMenu={handler}
            style={{
                width: "100%",
                minHeight: "100%",
                whiteSpace: "nowrap",
                cursor: "default",
                userSelect: "none",
            }}
        >
            <MemoSectionsContextMenu
                sections={sections}
                setSections={setSections}
                contextMenuInfo={info}
                setContextMenuInfo={setInfo}
                getLabel={getSectionLabel}
                closeOnClickOutside
            >
                <Menu.Divider />
                <Menu.Sub openDelay={120} closeDelay={150}>
                    <Menu.Sub.Target>
                        <Menu.Sub.Item
                            ref={statusFiltersItemRef}
                            leftSection={<Box miw="1rem" />}
                            rightSection={<Icon.ChevronRight size="12" style={{ marginRight: "-0.4rem" }} />}
                            onMouseDown={(e) => { e.stopPropagation(); }}
                        >
                            {t("filters.statusFiltersSubmenu")}
                        </Menu.Sub.Item>
                    </Menu.Sub.Target>

                    <Menu.Sub.Dropdown>
                        {statusFilters.map((f, index) =>
                            f.required !== true
                            && <Menu.Item
                                key={f.name}
                                onClick={() => { onStatusFiltersSubmenuItemClick(index); }}
                                leftSection={statusFiltersVisibility[f.name] ? <Icon.Check size="1rem" /> : <Box miw="1rem" />}
                            >
                                {statusLabel(f.name)}
                            </Menu.Item>)}
                    </Menu.Sub.Dropdown>
                </Menu.Sub>

                <Menu.Divider />
                <Menu.Item
                    leftSection={compactDirectories ? <Icon.Check size="1rem" /> : <Box miw="1rem" />}
                    onClick={onCompactDirectoriesClick}
                >
                    {t("filters.compactDirectories")}
                </Menu.Item>
                <Menu.Item
                    leftSection={recursiveDirectories ? <Icon.Check size="1rem" /> : <Box miw="1rem" />}
                    onClick={onRecursiveDirectoriesClick}
                >
                    {t("filters.recursiveDirectories")}
                </Menu.Item>
                <Menu.Item
                    leftSection={showSizes ? <Icon.Check size="1rem" /> : <Box miw="1rem" />}
                    onClick={onShowSizesClick}
                >
                    {t("filters.showSizes")}
                </Menu.Item>
                <Menu.Item
                    leftSection={selectOnDoubleClick ? <Icon.Check size="1rem" /> : <Box miw="1rem" />}
                    onClick={(e) => {
                        e.stopPropagation();
                        setSelectOnDoubleClick(!selectOnDoubleClick);
                    }}
                >
                    {t("filters.selectAllOnDoubleClick")}
                </Menu.Item>
            </MemoSectionsContextMenu>
            {showStatus && <div style={{ order: sectionsMap.Status }}>
                <Divider mx="sm" label={t("filters.sections.Status")} labelPosition="center" />
                {statusRows.map(({ id, filter, indented, stats }) => <FilterRow
                    key={id}
                    id={id}
                    filter={filter}
                    indented={indented}
                    label={statusLabel(filter.name)}
                    {...stats}
                    {...rowProps}
                />)}
            </div>}
            {showRelations && <div style={{ order: sectionsMap.CrossSeed }}>
                <Divider
                    mx="sm"
                    mt="md"
                    label={t("filters.sections.CrossSeed")}
                    labelPosition="center"
                />
                {relationsIncomplete && <Box px="xs" c="orange">{t("relations.incomplete")}</Box>}
                {relationsError
                    ? <Box px="xs">{t("relations.unavailable")}</Box>
                    : relationRows.map(({ filter, stats }) => <FilterRow
                        key={filter.name}
                        id={`relation-${filter.name}`}
                        filter={filter}
                        label={t(`relations.${filter.name}`)}
                        {...stats}
                        {...rowProps}
                    />)}
            </div>}
            {showDirectories && <div style={{ order: sectionsMap.Directories }}>
                <Divider
                    mx="sm"
                    mt="md"
                    label={t("filters.sections.Directories")}
                    labelPosition="center"
                />
                {dirs.map((d) =>
                    <DirFilterRow
                        key={`dir-${d.path}`}
                        id={`dir-${d.path}`}
                        dir={d}
                        expanded={expandedPaths.has(d.path)}
                        expandedReducer={expandedReducer}
                        {...rowProps}
                    />)}
            </div>}
            {sections[sectionsMap.Labels].visible && <div style={{ order: sectionsMap.Labels }}>
                <Divider
                    mx="sm"
                    mt="md"
                    label={t("filters.sections.Labels")}
                    labelPosition="center"
                />
                <FilterRow
                    id="nolabels"
                    filter={noLabelsFilter}
                    label={t("filters.noLabels")}
                    {...noLabels}
                    {...rowProps}
                />
                {Object.keys(labels).sort().map((label) =>
                    <LabelFilterRow
                        key={`labels-${label}`}
                        label={label}
                        {...labels[label]}
                        {...rowProps}
                    />)}
            </div>}
            {sections[sectionsMap.Trackers].visible && <div style={{ order: sectionsMap.Trackers, containerType: "inline-size" }}>
                <Divider
                    mx="sm"
                    mt="md"
                    label={<Flex align="center" gap="xs">
                        {t("filters.sections.Trackers")}
                        {activeTracker !== undefined && <ActionIcon
                            size="xs"
                            variant="subtle"
                            title={t("filters.clearTracker")}
                            aria-label={t("filters.clearTracker")}
                            onClick={() => { setCurrentFilters({ verb: "toggle", filter: activeTracker }); }}
                        >
                            <Icon.XLg size="0.8rem" />
                        </ActionIcon>}
                    </Flex>}
                    labelPosition="center"
                />
                {Object.keys(trackers).sort().map((tracker) =>
                    <TrackerFilterRow
                        key={tracker}
                        tracker={tracker}
                        {...trackers[tracker]}
                        {...rowProps}
                    />)}
            </div>}
            {sections[sectionsMap.Errors].visible && <div style={{ order: sectionsMap.Errors }}>
                <Divider
                    mx="sm"
                    mt="md"
                    label={t("filters.sections.Errors")}
                    labelPosition="center"
                />
                {errorNames.map((error) =>
                    <FilterRow
                        key={`error-${error}`}
                        id={`error-${error}`}
                        label={error}
                        filter={{ name: error, filter: (torrent: Torrent) => torrent.cachedError === error, icon: StatusIcons.Error }}
                        {...(errors[error] ?? noMatches)}
                        {...rowProps}
                    />)}
            </div>}

        </Flex>
    );
});
