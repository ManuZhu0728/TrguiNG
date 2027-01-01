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

import "css/torrenttable.css";
import React, { memo, useCallback, useContext, useEffect, useMemo } from "react";
import type { Torrent } from "rpc/torrent";
import { useServerTorrentData, useServerRpcVersion, useServerSelectedTorrents } from "rpc/torrent";
import type { TorrentAllFieldsType, TorrentFieldsType } from "rpc/transmission";
import { PriorityColors, PriorityStrings, Status, StatusStrings, TorrentMinimumFields } from "rpc/transmission";
import type { ColumnDef, VisibilityState } from "@tanstack/react-table";
import { bytesToHumanReadableStr, directoryForClipboard, ensurePathDelimiter, fileSystemSafeName, modKeyString, pathMapFromServer, secondsToHumanReadableStr, timestampToDateString, torrentProgressbarStyle } from "trutil";
import { ProgressBar } from "../progressbar";
import type { AccessorFn, CellContext } from "@tanstack/table-core";
import type { TableSelectReducer } from "./common";
import { EditableNameField, TrguiTable } from "./common";
import { Anchor, Badge, Box, Kbd, Menu, Text, useMantineTheme } from "@mantine/core";
import { ConfigContext, ServerConfigContext } from "config";
import { StatusIconMap, Error as StatusIconError, Magnetizing, CompletedStopped } from "components/statusicons";
import { useMutateTorrentPath, useSession, useTorrentAction } from "queries";
import { notifications } from "@mantine/notifications";
import type { ContextMenuInfo } from "components/contextmenu";
import { ContextMenu, useContextMenu } from "components/contextmenu";
import type { ModalCallbacks } from "components/modals/servermodals";
import type { TorrentActionMethodsType } from "rpc/client";
import * as Icon from "react-bootstrap-icons";
import { useHotkeysContext } from "hotkeys";
import { useTranslation } from "react-i18next";
const { TAURI, invoke, copyToClipboard } = await import(/* webpackChunkName: "taurishim" */"taurishim");

interface TableFieldProps {
    torrent: Torrent,
    fieldName: TorrentAllFieldsType,
}

interface TableFieldSimple {
    name: TorrentFieldsType,
    label: string,
    component: React.FunctionComponent<TableFieldProps> | React.NamedExoticComponent<TableFieldProps>,
    requiredFields?: TorrentFieldsType[],
}

interface TableFieldWithAccessor extends TableFieldSimple {
    columnId: string,
    accessorFn: AccessorFn<Torrent>,
}

type TableField = TableFieldSimple | TableFieldWithAccessor;

function isTableFieldWithAccessor(f: TableField): f is TableFieldWithAccessor {
    return (f as TableFieldWithAccessor).accessorFn !== undefined;
}

const TimeField = memo(function TimeField(props: TableFieldProps) {
    const { t } = useTranslation();
    if (props.fieldName in props.torrent) {
        return <div>{secondsToHumanReadableStr(props.torrent[props.fieldName], t)}</div>;
    } else {
        return <></>;
    }
}, (prev, next) => {
    const previousValue = prev.torrent[prev.fieldName] as number;
    const nextValue = next.torrent[next.fieldName] as number;
    return Math.abs((previousValue - nextValue) / nextValue) < 1 / 60 / 60;
});

const AllFields: readonly TableField[] = [
    {
        name: "name",
        label: "Name",
        component: NameField,
        requiredFields: ["name", "error", "trackerStats", "leftUntilDone"] as TorrentFieldsType[],
    },
    { name: "totalSize", label: "Size", component: ByteSizeField },
    { name: "sizeWhenDone", label: "Size to download", component: ByteSizeField },
    { name: "leftUntilDone", label: "Size left", component: ByteSizeField },
    { name: "haveValid", label: "Have", component: ByteSizeField },
    { name: "downloadedEver", label: "Downloaded", component: ByteSizeField },
    { name: "uploadedEver", label: "Uploaded", component: ByteSizeField },
    {
        name: "uploadedEver",
        label: "U/D",
        component: UploadRatioField,
        accessorFn: (t) => t.uploadedEver === 0 ? 0 : t.uploadedEver / t.downloadedEver,
        columnId: "simpleRatio",
        requiredFields: ["uploadedEver", "downloadedEver"] as TorrentFieldsType[],
    },
    {
        name: "percentDone",
        label: "Done",
        component: PercentBarField,
        requiredFields: ["percentDone", "rateDownload", "rateUpload"] as TorrentFieldsType[],
    },
    { name: "rateDownload", label: "Down speed", component: ByteRateField },
    { name: "rateUpload", label: "Up speed", component: ByteRateField },
    {
        name: "status",
        label: "Status",
        component: StatusField,
        requiredFields: ["status", "sequential_download"],
    },
    { name: "addedDate", label: "Added on", component: DateField },
    {
        name: "id",
        label: "Related torrents",
        component: RelatedCountField,
        columnId: "relatedCount",
        accessorFn: (torrent) => torrent.relatedCount,
    },
    {
        name: "peersSendingToUs",
        label: "Seeds",
        component: SeedsField,
        columnId: "peersSendingToUs",
        accessorFn: (t) => t.peersSendingToUs * 1e+6 + t.cachedSeedsTotal,
    },
    {
        name: "peersGettingFromUs",
        label: "Peers",
        component: PeersField,
        columnId: "peersGettingFromUs",
        accessorFn: (t) => t.peersGettingFromUs * 1e+6 + t.cachedPeersTotal,
    },
    { name: "eta", label: "ETA", component: EtaField },
    { name: "uploadRatio", label: "Ratio", component: FixedDecimalField },
    {
        name: "uploadRatio",
        label: "Ratio progress",
        component: RatioProgressField,
        columnId: "uploadRatioProgress",
        accessorFn: (t) => t.uploadRatio,
    },
    {
        name: "trackerStats",
        label: "Tracker",
        component: TrackerField,
        columnId: "tracker",
        accessorFn: (t) => t.cachedMainTracker,
    },
    {
        name: "trackerStats",
        label: "Tracker status",
        component: TrackerStatusField,
        columnId: "trackerStatus",
        accessorFn: (t) => t.cachedTrackerStatus,
    },
    {
        name: "trackerStats",
        label: "Tracker downloads",
        component: TrackerDownloadsField,
        columnId: "trackerDownloads",
        accessorFn: (t) => t.cachedTrackerDlCount,
    },
    {
        name: "errorString",
        label: "Error",
        component: ErrorField,
        columnId: "error",
        accessorFn: (t) => t.cachedError,
    },
    { name: "doneDate", label: "Completed on", component: DateField },
    { name: "activityDate", label: "Last active", component: DateDiffField },
    { name: "downloadDir", label: "Path", component: StringField },
    { name: "bandwidthPriority", label: "Priority", component: PriorityField },
    { name: "id", label: "ID", component: PositiveNumberField },
    { name: "queuePosition", label: "Queue position", component: PositiveNumberField },
    { name: "secondsSeeding", label: "Seeding time", component: TimeField },
    { name: "isPrivate", label: "Private", component: BoolField },
    { name: "labels", label: "Labels", component: LabelsField },
    { name: "group", label: "Bandwidth group", component: StringField },
    { name: "file-count", label: "File count", component: PositiveNumberField },
    { name: "pieceCount", label: "Piece count", component: PositiveNumberField },
    { name: "metadataPercentComplete", label: "Metadata", component: PercentBarField },
] as const;

function NameField(props: TableFieldProps) {
    const { t } = useTranslation();
    let StatusIcon = StatusIconMap[props.torrent.status];
    if (props.torrent.status === Status.downloading && props.torrent.pieceCount === 0) {
        StatusIcon = Magnetizing;
    }
    if (props.torrent.status === Status.stopped
        && props.torrent.sizeWhenDone > 0
        && props.torrent.leftUntilDone === 0) {
        StatusIcon = CompletedStopped;
    }

    if ((props.torrent.error !== undefined && props.torrent.error > 0)
        || props.torrent.cachedError !== "") {
        StatusIcon = StatusIconError;
    }

    const currentName = useMemo(() => props.torrent[props.fieldName], [props.fieldName, props.torrent]);

    const mutation = useMutateTorrentPath();

    const updateTorrentName = useCallback((name: string, onStart: () => void, onEnd: () => void) => {
        onStart();
        const path = fileSystemSafeName(props.torrent.name);
        name = fileSystemSafeName(name);
        if (name === path) {
            onEnd();
        } else {
            mutation.mutate(
                { torrentId: props.torrent.id, path, name },
                {
                    onSettled: onEnd,
                    onError: () => { notifications.show({ color: "red", message: t("torrents.notifications.failedRename") }); },
                });
        }
    }, [mutation, props.torrent.id, props.torrent.name, t]);

    const rpcVersion = useServerRpcVersion();

    return (
        <EditableNameField currentName={currentName} onUpdate={rpcVersion >= 15 ? updateTorrentName : undefined}>
            <Box pb="xs" className="icon-container">
                <StatusIcon />
            </Box>
        </EditableNameField>
    );
}

function BoolField(props: TableFieldProps) {
    return (
        <div>
            {props.torrent[props.fieldName] ? "Yes" : "No"}
        </div>
    );
}

function StringField(props: TableFieldProps) {
    return (
        <div>
            {props.torrent[props.fieldName]}
        </div>
    );
}

function PositiveNumberField(props: TableFieldProps) {
    const num = props.torrent[props.fieldName];
    return (
        <div style={{ width: "100%", textAlign: "right" }}>
            {num < 0 ? "" : num}
        </div>
    );
}

function FixedDecimalField(props: TableFieldProps) {
    const num = props.torrent[props.fieldName];
    return (
        <div style={{ width: "100%", textAlign: "right" }}>
            {num < 0 ? "" : Number(num).toFixed(2)}
        </div>
    );
}

function RatioProgressField(props: TableFieldProps) {
    const { data: session } = useSession(false);
    const ratio = props.torrent[props.fieldName];
    const label = ratio < 0 ? "" : Number(ratio).toFixed(2);
    let lim = Number(session?.seedRatioLimit ?? 2);
    if (lim <= 0) lim = 2;
    const now = Math.max(0, Math.min(1, ratio / lim)) * 100;
    return <ProgressBar
        now={now}
        className="white-outline"
        label={label}
        variant={ratio >= lim ? "green" : "default"}
    />;
}

function UploadRatioField(props: TableFieldProps) {
    return (
        <div style={{ width: "100%", textAlign: "right" }}>
            {props.torrent.uploadedEver === 0
                ? "-"
                : props.torrent.downloadedEver === 0
                    ? "∞"
                    : (props.torrent.uploadedEver / props.torrent.downloadedEver).toFixed(2)}
        </div>
    );
}

function RelatedCountField({ torrent }: TableFieldProps) {
    const { t } = useTranslation();
    const { showRelations, relationsIncomplete } = useServerTorrentData();
    if (torrent.relatedCount === 1) return <Box mx="auto">1</Box>;
    return <Anchor
        component="button"
        mx="auto"
        size="inherit"
        c="inherit"
        underline="always"
        title={relationsIncomplete ? t("relations.incomplete") : t("relations.view")}
        onClick={(event) => {
            event.stopPropagation();
            showRelations(torrent.id);
        }}
    >
        {relationsIncomplete && torrent.relatedCount !== undefined && "≥"}
        {torrent.relatedCount ?? "—"}
    </Anchor>;
}

function SeedsField(props: TableFieldProps) {
    const sending = props.torrent.peersSendingToUs as number;
    const totalSeeds = props.torrent.cachedSeedsTotal;
    return (
        <div style={{ width: "100%", textAlign: "right" }}>
            {totalSeeds < 0 ? `${sending}` : `${sending} / ${totalSeeds}`}
        </div>
    );
}

function PeersField(props: TableFieldProps) {
    const getting = props.torrent.peersGettingFromUs as number;
    const totalPeers = props.torrent.cachedPeersTotal;
    return (
        <div style={{ width: "100%", textAlign: "right" }}>
            {totalPeers < 0 ? `${getting}` : `${getting} / ${totalPeers}`}
        </div>
    );
}

export function EtaField(props: TableFieldProps) {
    const seconds = props.torrent[props.fieldName];
    if (seconds >= 0) return <TimeField {...props} />;
    else if (seconds === -1) return <></>;
    else return <div>∞</div>;
}

export function TrackerField(props: TableFieldProps) {
    const { t } = useTranslation();
    return <div>{props.torrent.cachedMainTracker === "<No trackers>" ? t("tables.trackers.noTrackers") : props.torrent.cachedMainTracker}</div>;
}

function TrackerStatusField(props: TableFieldProps) {
    const { t } = useTranslation();
    const status = props.torrent.cachedTrackerStatus;
    return <div>
        {status === "Updating"
            ? t("tables.trackers.states.updating")
            : status === "Working" ? t("tables.trackers.states.working") : status}
    </div>;
}

function TrackerDownloadsField(props: TableFieldProps) {
    return <div style={{ width: "100%", textAlign: "right" }}>
        {props.torrent.cachedTrackerDlCount >= 0 ? props.torrent.cachedTrackerDlCount : ""}
    </div>;
}

function ErrorField(props: TableFieldProps) {
    return <div>{props.torrent.cachedError}</div>;
}

function PriorityField(props: TableFieldProps) {
    const { t } = useTranslation();
    const priority = props.torrent[props.fieldName];
    const priorityName = PriorityStrings.get(priority);
    return <Badge radius="md" variant="filled" bg={PriorityColors.get(priority)}>
        {priorityName !== undefined ? t(`torrents.priority.${priorityName}`) : ""}
    </Badge>;
}

export function LabelsField(props: TableFieldProps) {
    const labels: string[] | undefined = props.torrent.labels;
    return <>
        {labels?.map((label) => <Badge
            key={label}
            radius="md"
            variant="filled"
            className="torrent-label white-outline"
        >
            {label}
        </Badge>)}
    </>;
}

export function StatusField(props: TableFieldProps) {
    const { t } = useTranslation();
    let statusKey: string = StatusStrings[props.torrent.status];
    if (props.torrent.status === Status.downloading && props.torrent.pieceCount === 0) statusKey = "Magnetizing";
    const localized = t(`torrents.status.${statusKey}`);
    const isSequential = props.torrent.status === Status.downloading && props.torrent.sequential_download === true;
    return <div>{isSequential ? t("torrents.statusSequential", { status: localized }) : localized}</div>;
}

export function DateField(props: TableFieldProps) {
    const config = useContext(ConfigContext);
    const date = props.torrent[props.fieldName] > 0
        ? timestampToDateString(props.torrent[props.fieldName], config)
        : "";
    return <div>{date}</div>;
}

export function DateDiffField(props: TableFieldProps) {
    // Refresh the relative time on list updates even when this torrent is unchanged.
    useServerTorrentData();
    const { t } = useTranslation();
    const config = useContext(ConfigContext);
    const date = props.torrent[props.fieldName] > 0
        ? timestampToDateString(props.torrent[props.fieldName], config)
        : "";
    const seconds = Math.floor(Date.now() / 1000) - props.torrent[props.fieldName];
    return <div title={date} style={{ width: "100%", textAlign: "right" }}>
        {seconds < 30
            ? t("torrents.dateDiff.now")
            : date === "" ? "" : t("torrents.dateDiff.ago", { duration: secondsToHumanReadableStr(seconds) })}
    </div>;
}

function ByteSizeField(props: TableFieldProps) {
    const field = props.torrent[props.fieldName];
    const stringValue = useMemo(() => {
        return bytesToHumanReadableStr(field);
    }, [field]);

    return <div style={{ width: "100%", textAlign: "right" }}>{stringValue}</div>;
}

function ByteRateField(props: TableFieldProps) {
    const field = props.torrent[props.fieldName];
    const stringValue = useMemo(() => {
        return field > 0 ? `${bytesToHumanReadableStr(field)}/s` : "";
    }, [field]);

    return <div style={{ width: "100%", textAlign: "right" }}>{stringValue}</div>;
}

function PercentBarField(props: TableFieldProps) {
    const config = useContext(ConfigContext);
    const now = props.torrent[props.fieldName] * 100;
    const progressbarStyle = torrentProgressbarStyle(props.torrent, config);

    return <ProgressBar
        now={now}
        className="white-outline"
        {...progressbarStyle}
    />;
}

function buildColumns(t: (key: string) => string): Array<ColumnDef<Torrent>> {
    return AllFields.map((f): ColumnDef<Torrent> => {
        const cell = (props: CellContext<Torrent, unknown>) => {
            return <f.component fieldName={f.name} torrent={props.row.original} />;
        };
        const columnId = isTableFieldWithAccessor(f) ? f.columnId : f.name;
        const header = t(`torrents.columns.${columnId}`);
        if (isTableFieldWithAccessor(f)) {
            return {
                header,
                accessorFn: f.accessorFn,
                id: f.columnId,
                cell,
            };
        }
        return {
            header,
            accessorKey: f.name,
            cell,
        };
    });
}

const ColumnRequiredFields = AllFields.map(
    (f) => ({
        id: (f as TableFieldWithAccessor).columnId ?? f.name,
        requires: f.requiredFields ?? [f.name],
    }),
);

function getRequiredFields(visibilityState: VisibilityState): TorrentFieldsType[] {
    const set = ColumnRequiredFields.reduce(
        (set: Set<TorrentFieldsType>, f) => {
            if (!(f.id in visibilityState) || visibilityState[f.id]) {
                f.requires.forEach((r) => set.add(r));
            }
            return set;
        },
        new Set<TorrentFieldsType>());

    // add bare minimum fields
    TorrentMinimumFields.forEach((f) => set.add(f));
    if (TAURI) set.add("hashString");

    return Array.from(set).sort();
}

export function useInitialTorrentRequiredFields() {
    const config = useContext(ConfigContext);

    return useMemo(
        () => getRequiredFields(config.getTableColumnVisibility("torrents")),
        [config]);
}

export function TorrentTable(props: {
    modals: React.RefObject<ModalCallbacks>,
    torrents: Torrent[],
    relationSourceId?: number,
    scrollPosition?: React.MutableRefObject<ScrollToOptions>,
    emptyMessage?: React.ReactNode,
    setCurrentTorrent: (id: string) => void,
    selectedTorrents: Set<number>,
    selectedReducer: TableSelectReducer,
    onColumnVisibilityChange: React.Dispatch<TorrentFieldsType[]>,
    scrollToRow?: { id: string },
}) {
    const { t } = useTranslation();
    const serverConfig = useContext(ServerConfigContext);

    const config = useContext(ConfigContext);
    const related = props.relationSourceId !== undefined;
    const columns = useMemo(() => {
        const columns = buildColumns(t);
        if (related) columns.push({
            id: "overlap",
            header: t("relations.overlap"),
            accessorFn: (torrent) => torrent.overlap,
            cell: ({ row }) => <div>{t(row.original.overlap === "full" ? "relations.full" : "relations.partial")}</div>,
            size: 112,
        }, {
            accessorKey: "sharedFileCount",
            header: t("relations.sharedFiles"),
            cell: ({ row }) => <Box mx="auto">{row.original.sharedFileCount}</Box>,
            size: 106,
        });
        return columns;
    }, [t, related]);

    // Keep the user's main table layout intact when sorting or resizing the related list.
    const temporarySettings = useMemo(() => {
        if (!related) return undefined;
        const saved = config.values.interface.tables.torrents;
        const extra = ["overlap", "sharedFileCount"];
        if (saved.columnVisibility.tracker === false) extra.unshift("tracker");
        if (saved.columnVisibility.relatedCount === false) extra.push("relatedCount");
        const columnOrder = saved.columnOrder.filter((id) => !extra.includes(id));
        const afterName = columnOrder.indexOf("name") + 1;
        columnOrder.splice(columnOrder[afterName] === "tracker" ? afterName + 1 : afterName, 0, ...extra);
        return {
            ...saved,
            columnOrder,
            columnVisibility: { ...saved.columnVisibility, tracker: true, relatedCount: true },
        };
    }, [config, related]);

    const getRowId = useCallback((torrent: Torrent) => String(torrent.id), []);

    const { onColumnVisibilityChange } = props;
    const onVisibilityChange = useCallback(
        (visibility: VisibilityState) => { onColumnVisibilityChange(getRequiredFields(visibility)); },
        [onColumnVisibilityChange],
    );

    const onRowDoubleClick = useCallback((torrent: Torrent, reveal: boolean = false) => {
        if (TAURI) {
            if (torrent.downloadDir === undefined || torrent.downloadDir === "") return;
            let path = torrent.downloadDir as string;
            if (!path.endsWith("/") && !path.endsWith("\\")) {
                path = path + "/";
            }
            path = path + fileSystemSafeName(torrent.name);
            path = pathMapFromServer(path, serverConfig);
            invoke("shell_open", { path, reveal }).catch(() => {
                notifications.show({
                    title: t("torrents.notifications.errorOpenPath"),
                    message: path,
                    color: "red",
                });
            });
        } else {
            props.modals.current?.editTorrent();
        }
    }, [props.modals, serverConfig, t]);

    const serverSelected = useServerSelectedTorrents();
    const selected = useMemo(() => Array.from(serverSelected).map(String), [serverSelected]);

    const [info, setInfo, handler] = useContextMenu();

    return (
        <Box
            w="100%"
            h="100%"
            mih={0}
            onContextMenu={handler}
        >
            <MemoizedTorrentContextMenu
                contextMenuInfo={info}
                setContextMenuInfo={setInfo}
                modals={props.modals}
                onRowDoubleClick={onRowDoubleClick}
            />
            <TrguiTable<Torrent>
                key={props.relationSourceId ?? "all"}
                tablename="torrents"
                temporarySettings={temporarySettings}
                scrollPosition={props.scrollPosition}
                emptyMessage={props.emptyMessage}
                columns={columns}
                data={props.torrents}
                getRowId={getRowId}
                selected={selected}
                selectedReducer={props.selectedReducer}
                setCurrent={props.setCurrentTorrent}
                onVisibilityChange={onVisibilityChange}
                onRowDoubleClick={onRowDoubleClick}
                scrollToRow={props.scrollToRow}
            />
        </Box>
    );
}

function TorrentContextMenu(props: {
    contextMenuInfo: ContextMenuInfo,
    setContextMenuInfo: (i: ContextMenuInfo) => void,
    modals: React.RefObject<ModalCallbacks>,
    onRowDoubleClick: (t: Torrent, reveal: boolean) => void,
}) {
    const { t } = useTranslation();
    const serverData = useServerTorrentData();
    const serverSelected = useServerSelectedTorrents();
    const rpcVersion = useServerRpcVersion();

    const { onRowDoubleClick } = props;
    const onOpen = useCallback((reveal: boolean) => {
        const torrent = serverData.torrents.find((t) => t.id === serverData.current);
        if (torrent === undefined) return;
        onRowDoubleClick(torrent, reveal);
    }, [onRowDoubleClick, serverData]);

    const mutate = useTorrentAction();

    const torrentAction = useCallback((method: TorrentActionMethodsType, successMessage: string) => {
        mutate(
            {
                method,
                torrentIds: Array.from(serverSelected),
            },
            {
                onSuccess: () => {
                    notifications.show({
                        message: successMessage,
                        color: "green",
                    });
                },
            },
        );
    }, [mutate, serverSelected]);

    const copySelected = useCallback((field: "magnetLink" | "name" | "downloadDir" | "fullPath") => {
        const values = new Set<string>();
        for (const torrent of serverData.torrents) {
            if (!serverSelected.has(torrent.id)) continue;
            values.add(field === "fullPath"
                ? ensurePathDelimiter(torrent.downloadDir) + torrent.name
                : field === "downloadDir" ? directoryForClipboard(torrent.downloadDir) : torrent[field]);
        }
        if (values.size === 0) return;

        copyToClipboard(Array.from(values).join("\n"));
        notifications.show({
            message: field === "magnetLink"
                ? t(values.size > 1 ? "torrents.notifications.magnetCopiedMulti" : "torrents.notifications.magnetCopiedSingle")
                : t("torrents.notifications.copied"),
            color: "green",
        });
    }, [serverData.torrents, serverSelected, t]);

    const hk = useHotkeysContext();

    useEffect(() => {
        hk.handlers.copyToClipboard = () => {
            copySelected("magnetLink");
        };
        return () => {
            hk.handlers.copyToClipboard = () => { };
        };
    }, [copySelected, hk]);

    const theme = useMantineTheme();

    return (
        <ContextMenu contextMenuInfo={props.contextMenuInfo} setContextMenuInfo={props.setContextMenuInfo}>
            <Box miw="14rem">
                {TAURI && <>
                    <Menu.Item
                        onClick={() => { onOpen(false); }}
                        leftSection={<Icon.BoxArrowUpRight size="1.1rem" />}
                        disabled={serverData.current === undefined}
                    >
                        <Text fw="bold">{t("torrents.menu.open")}</Text>
                    </Menu.Item>
                    <Menu.Item
                        onClick={() => { onOpen(true); }}
                        leftSection={<Icon.Folder2Open size="1.1rem" />}
                        disabled={serverData.current === undefined}
                    >
                        <Text>{t("torrents.menu.openFolder")}</Text>
                    </Menu.Item>
                    <Menu.Divider />
                </>}
                <Menu.Item
                    onClick={() => { torrentAction("torrent-start-now", t("torrents.notifications.torrentsStarted")); }}
                    leftSection={<Icon.LightningFill size="1.1rem" />}
                    disabled={serverSelected.size === 0}
                >
                    {t("torrents.menu.forceStart")}
                </Menu.Item>
                <Menu.Item
                    onClick={() => { torrentAction("torrent-start", t("torrents.notifications.torrentsStarted")); }}
                    leftSection={<Icon.PlayCircleFill size="1.1rem" />}
                    rightSection={<Kbd>F3</Kbd>}
                    disabled={serverSelected.size === 0}
                >
                    {t("torrents.menu.start")}
                </Menu.Item>
                <Menu.Item
                    onClick={() => { torrentAction("torrent-stop", t("torrents.notifications.torrentsStopped")); }}
                    leftSection={<Icon.PauseCircleFill size="1.1rem" />}
                    rightSection={<Kbd>F4</Kbd>}
                    disabled={serverSelected.size === 0}
                >
                    {t("torrents.menu.pause")}
                </Menu.Item>
                <Menu.Item
                    onClick={() => { torrentAction("torrent-verify", t("torrents.notifications.torrentsVerifying")); }}
                    leftSection={<Icon.CheckAll size="1.1rem" />}
                    disabled={serverSelected.size === 0}
                >
                    {t("torrents.menu.verify")}
                </Menu.Item>
                <Menu.Item
                    onClick={() => { torrentAction("torrent-reannounce", t("torrents.notifications.torrentsReannounced")); }}
                    leftSection={<Icon.Wifi size="1.1rem" />}
                    disabled={serverSelected.size === 0}
                >
                    {t("torrents.menu.reannounce")}
                </Menu.Item>
                <Menu.Sub openDelay={120} closeDelay={150}>
                    <Menu.Sub.Target>
                        <Menu.Sub.Item
                            leftSection={<Icon.Copy size="1.1rem" />}
                            rightSection={<Icon.ChevronRight size="0.8rem" />}
                            disabled={serverSelected.size === 0}
                        >
                            {t("native.copy")}
                        </Menu.Sub.Item>
                    </Menu.Sub.Target>
                    <Menu.Sub.Dropdown>
                        <Menu.Item
                            onClick={() => { copySelected("magnetLink"); }}
                            leftSection={<Icon.MagnetFill size="1.1rem" />}
                            rightSection={<Kbd>{`${modKeyString()} C`}</Kbd>}
                        >
                            {t("torrents.menu.magnetLink")}
                        </Menu.Item>
                        <Menu.Item
                            onClick={() => { copySelected("name"); }}
                            leftSection={<Icon.FileEarmarkText size="1.1rem" />}
                        >
                            {t("torrents.columns.name")}
                        </Menu.Item>
                        <Menu.Item
                            onClick={() => { copySelected("downloadDir"); }}
                            leftSection={<Icon.Folder size="1.1rem" />}
                        >
                            {t("torrents.menu.downloadDir")}
                        </Menu.Item>
                        <Menu.Item
                            onClick={() => { copySelected("fullPath"); }}
                            leftSection={<Icon.FolderSymlink size="1.1rem" />}
                        >
                            {t("torrents.menu.fullPath")}
                        </Menu.Item>
                    </Menu.Sub.Dropdown>
                </Menu.Sub>
                <Menu.Sub openDelay={120} closeDelay={150}>
                    <Menu.Sub.Target>
                        <Menu.Sub.Item
                            leftSection={<Icon.ThreeDots size="1.1rem" />}
                            rightSection={<Icon.ChevronRight size="0.8rem" />}
                            disabled={serverSelected.size === 0}
                        >
                            {t("torrents.menu.queue")}
                        </Menu.Sub.Item>
                    </Menu.Sub.Target>

                    <Menu.Sub.Dropdown>
                        <Menu.Item
                            onClick={() => { torrentAction("queue-move-top", t("torrents.notifications.torrentsQueueUpdated")); }}
                            leftSection={<Icon.ChevronDoubleUp size="1.1rem" />}
                        >
                            {t("torrents.menu.queueMoveTop")}
                        </Menu.Item>
                        <Menu.Item
                            onClick={() => { torrentAction("queue-move-up", t("torrents.notifications.torrentsQueueUpdated")); }}
                            leftSection={<Icon.ChevronUp size="1.1rem" />}
                        >
                            {t("torrents.menu.queueMoveUp")}
                        </Menu.Item>
                        <Menu.Item
                            onClick={() => { torrentAction("queue-move-down", t("torrents.notifications.torrentsQueueUpdated")); }}
                            leftSection={<Icon.ChevronDown size="1.1rem" />}
                        >
                            {t("torrents.menu.queueMoveDown")}
                        </Menu.Item>
                        <Menu.Item
                            onClick={() => { torrentAction("queue-move-bottom", t("torrents.notifications.torrentsQueueUpdated")); }}
                            leftSection={<Icon.ChevronDoubleDown size="1.1rem" />}
                        >
                            {t("torrents.menu.queueMoveBottom")}
                        </Menu.Item>
                    </Menu.Sub.Dropdown>
                </Menu.Sub>

                <Menu.Item
                    onClick={() => props.modals.current?.move()}
                    leftSection={<Icon.FolderFill size="1.1rem" />}
                    disabled={serverSelected.size === 0}
                    rightSection={<Kbd>F6</Kbd>}
                >
                    {t("torrents.menu.move")}
                </Menu.Item>
                <Menu.Item
                    onClick={() => props.modals.current?.setLabels()}
                    leftSection={<Icon.TagsFill size="1.1rem" />}
                    disabled={serverSelected.size === 0}
                    rightSection={<Kbd>F7</Kbd>}
                >
                    {t("torrents.menu.setLabels")}
                </Menu.Item>
                <Menu.Item
                    onClick={() => props.modals.current?.remove()}
                    leftSection={<Icon.XCircleFill size="1.1rem" color={theme.colors.red[6]} />}
                    disabled={serverSelected.size === 0}
                    rightSection={<Kbd>del</Kbd>}
                >
                    {t("torrents.menu.remove")}
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item
                    onClick={() => props.modals.current?.editTrackers()}
                    leftSection={<Icon.Wifi size="1.1rem" />}
                    disabled={serverSelected.size === 0 || (serverSelected.size > 1 && rpcVersion < 17)}
                >
                    {t("torrents.menu.trackers")}
                </Menu.Item>
                <Menu.Item
                    onClick={() => props.modals.current?.editTorrent()}
                    leftSection={<Icon.GearFill size="1.1rem" />}
                    disabled={serverSelected.size === 0}
                >
                    {t("torrents.menu.properties")}
                </Menu.Item>
            </Box>
        </ContextMenu>
    );
}

const MemoizedTorrentContextMenu = memo(TorrentContextMenu);
