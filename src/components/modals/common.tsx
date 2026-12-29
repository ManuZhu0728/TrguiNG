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

import type { ModalProps } from "@mantine/core";
import {
    Button, Divider, Group, Loader, Modal, TagsInput,
    Text, TextInput, ActionIcon, Combobox, ScrollArea, useCombobox,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import classes from "./common.module.css";
import { ConfigContext, ServerConfigContext } from "config";
import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { bytesToHumanReadableStr, pathMapFromServer, pathMapToServer } from "trutil";
import { useFreeSpace, useSession } from "queries";
import * as Icon from "react-bootstrap-icons";
import { useServerSelectedTorrents, useServerTorrentData } from "rpc/torrent";
import { useHotkeysContext } from "hotkeys";
import { useTranslation } from "react-i18next";
const { TAURI, dialogOpen } = await import(/* webpackChunkName: "taurishim" */"taurishim");

export interface ModalState {
    opened: boolean,
    close: () => void,
}

export function HkModal(props: ModalProps) {
    const hk = useHotkeysContext();
    const { t } = useTranslation();

    useEffect(() => {
        hk.active = !props.opened;

        return () => {
            hk.active = true;
        };
    }, [props.opened, hk]);

    return <Modal {...props} closeButtonProps={{ "aria-label": t("modals.common.close"), ...props.closeButtonProps }}>{props.children}</Modal>;
}

interface SaveCancelModalProps extends ModalProps {
    onSave: () => void,
    onClose: () => void,
    saveLoading?: boolean,
    saveDisabled?: boolean,
}

export function SaveCancelModal({ onSave, onClose, children, saveLoading, saveDisabled, ...other }: SaveCancelModalProps) {
    const { t } = useTranslation();
    return (
        <HkModal onClose={onClose} {...other}>
            <Divider my="sm" />
            {children}
            <Divider my="sm" />
            <Group justify="center" gap="md">
                <Button
                    onClick={onSave}
                    variant="filled"
                    disabled={saveDisabled}
                    data-autofocus
                >
                    {saveLoading === true ? <Loader size="1rem" /> : t("modals.common.save")}
                </Button>
                <Button onClick={onClose} variant="light">{t("modals.common.cancel")}</Button>
            </Group>
        </HkModal>
    );
}

export function LimitedNamesList({ names, limit }: { names: string[], limit?: number }) {
    const { t } = useTranslation();
    limit = limit ?? 5;
    const visibleNames = names.slice(0, limit);

    return <>
        {visibleNames.map((s, i) => <Text
            key={i}
            mx="md"
            my="xs"
            px="sm"
            className={classes.limitedNamesText}
        >
            {s}
        </Text>)}
        {names.length > limit && <Text mx="xl" mb="md">{t("modals.common.moreNames", { count: names.length - limit })}</Text>}
    </>;
}

export function TorrentsNames() {
    const { t } = useTranslation();
    const serverData = useServerTorrentData();
    const serverSelected = useServerSelectedTorrents();

    const allNames = useMemo<string[]>(() => {
        if (serverSelected.size === 0) {
            return [t("modals.common.noTorrentSelected")];
        }
        return serverData.torrents.filter(
            (t) => serverSelected.has(t.id)).map((t) => t.name);
    }, [serverData, serverSelected, t]);

    return <LimitedNamesList names={allNames} />;
}

export interface LocationData {
    path: string,
    setPath: (s: string) => void,
    lastPaths: string[],
    addPath: (dir: string) => void,
    removePath: (dir: string) => void,
    browseHandler: () => void,
    inputLabel?: string,
    disabled?: boolean,
    focusPath?: boolean,
    allowDefault?: boolean,
}

export function useTorrentLocation(): LocationData {
    const { t } = useTranslation();
    const config = useContext(ConfigContext);
    const serverConfig = useContext(ServerConfigContext);
    const [lastPaths, setLastPaths] = useState([] as string[]);

    const updateLastPaths = useCallback(() => {
        const paths = [...serverConfig.lastSaveDirs];
        if (config.values.interface.sortLastSaveDirs) {
            paths.sort();
        }
        setLastPaths(paths);
        return paths;
    }, [config, serverConfig]);

    const [path, setPath] = useState<string>("");

    useEffect(() => {
        setPath(updateLastPaths()[0] ?? "");
    }, [updateLastPaths]);

    const browseHandler = useCallback(() => {
        const mappedLocation = pathMapFromServer(path, serverConfig);
        dialogOpen({
            title: t("modals.common.selectDirectory"),
            defaultPath: mappedLocation === "" ? undefined : mappedLocation,
            directory: true,
        }).then((directory) => {
            if (directory === null) return;
            const mappedPath = pathMapToServer((directory as string).replace(/\\/g, "/"), serverConfig);
            setPath(mappedPath.replace(/\\/g, "/"));
        }).catch(console.error);
    }, [serverConfig, path, setPath, t]);

    const addPath = useCallback((dir: string) => {
        config.addSaveDir(serverConfig.name, dir);
        updateLastPaths();
    }, [config, serverConfig, updateLastPaths]);

    const removePath = useCallback((dir: string) => {
        config.removeSaveDir(serverConfig.name, dir);
        const paths = updateLastPaths();
        setPath((current) => current === dir ? paths[0] ?? "" : current);
    }, [config, serverConfig, updateLastPaths]);

    return { path, setPath, lastPaths, addPath, removePath, browseHandler };
}

export function TorrentLocation(props: LocationData) {
    const { t } = useTranslation();
    const config = useContext(ConfigContext);
    const { torrents } = useServerTorrentData();
    const { data: session } = useSession(false);
    const defaultPath = props.allowDefault === true ? session?.["download-dir"] as string : undefined;
    const target = props.path || defaultPath || "";
    const [search, setSearch] = useState("");
    const [debouncedPath] = useDebouncedValue(target, 300);
    const directory = search === "" ? target : debouncedPath;
    const space = useFreeSpace(session, props.disabled !== true && directory === target, directory);
    const pending = directory !== target || space.loading;

    const combobox = useCombobox({
        onDropdownClose: () => {
            combobox.resetSelectedOption();
            setSearch("");
        },
    });

    const groups = useMemo(() => {
        const seen = new Set<string>();
        const unique = (path: string) => {
            const key = path.replaceAll("\\", "/").replace(/\/+$/, "") || path;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        };
        return [
            { name: "presetDirectories", paths: config.values.interface.preconfiguredDirs.filter(unique) },
            { name: "directoryHistory", paths: props.lastPaths.filter(unique), removable: true },
            { name: "torrentDirectories", paths: torrents.map((torrent) => torrent.downloadDir as string).filter(unique).sort() },
        ];
    }, [config, props.lastPaths, torrents]);

    const matches = combobox.dropdownOpened
        ? groups.map((group) => ({
            ...group,
            paths: group.paths.filter((path) => path.toLowerCase().includes(search)),
        })).filter((group) => group.paths.length > 0)
        : [];

    return <>
        <Group align="flex-end">
            <Combobox
                store={combobox}
                onOptionSubmit={(path) => {
                    props.setPath(path);
                    combobox.closeDropdown();
                }}
            >
                <Combobox.Target>
                    <TextInput
                        value={props.path}
                        label={props.inputLabel}
                        placeholder={defaultPath}
                        disabled={props.disabled}
                        onChange={(event) => {
                            const value = event.currentTarget.value;
                            props.setPath(value);
                            setSearch(value.toLowerCase());
                            combobox.resetSelectedOption();
                            combobox.openDropdown();
                        }}
                        onClick={() => { combobox.openDropdown(); }}
                        onBlur={() => { combobox.closeDropdown(); }}
                        style={{ flexGrow: 1 }}
                        data-autofocus={props.focusPath}
                        rightSection={
                            <ActionIcon
                                variant="subtle"
                                title={t("modals.common.selectDirectory")}
                                aria-label={t("modals.common.selectDirectory")}
                                disabled={props.disabled === true || groups.every((group) => group.paths.length === 0)}
                                onMouseDown={(event) => { event.preventDefault(); }}
                                onClick={() => {
                                    combobox.targetRef.current?.focus();
                                    if (search !== "") setSearch("");
                                    else combobox.toggleDropdown();
                                }}
                            >
                                <Icon.ChevronDown size="16" />
                            </ActionIcon>
                        }
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck="false"
                    />
                </Combobox.Target>
                <Combobox.Dropdown hidden={matches.length === 0}>
                    <Combobox.Options>
                        <ScrollArea.Autosize mah={240} type="auto" offsetScrollbars>
                            {matches.map((group) => <Combobox.Group key={group.name} label={t("modals.common." + group.name)}>
                                {group.paths.map((path) => <Combobox.Option key={path} value={path} aria-label={path || t("modals.common.emptyPath")}>
                                    <Group wrap="nowrap" justify="space-between">
                                        <Text size="sm" style={{ overflowWrap: "anywhere" }}>
                                            {path || t("modals.common.emptyPath")}
                                        </Text>
                                        {group.removable === true && <ActionIcon
                                            variant="subtle"
                                            title={t("modals.common.removePath")}
                                            aria-label={t("modals.common.removePath")}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                props.removePath(path);
                                            }}
                                            className="list-delete-icon"
                                        >
                                            <Icon.Trash size="12" />
                                        </ActionIcon>}
                                    </Group>
                                </Combobox.Option>)}
                            </Combobox.Group>)}
                        </ScrollArea.Autosize>
                    </Combobox.Options>
                </Combobox.Dropdown>
            </Combobox>
            {TAURI && <Button onClick={props.browseHandler} disabled={props.disabled}>{t("modals.common.browse")}</Button>}
        </Group>
        {props.disabled !== true && target !== "" && <Text size="xs" c="dimmed" mt={4}>
            {t("statusbar.free", {
                size: pending ? "…" : space.bytes === undefined ? t("version.unknown") : bytesToHumanReadableStr(space.bytes),
            })}
            {!pending && space.bytes === undefined && space.unavailable && " · " + t("modals.common.checkDirectory")}
        </Text>}
    </>;
}

interface TorrentLabelsProps {
    labels: string[],
    setLabels: React.Dispatch<string[]>,
    inputLabel?: string,
    disabled?: boolean,
    initiallyOpened?: boolean,
}

export function TorrentLabels(props: TorrentLabelsProps) {
    const config = useContext(ConfigContext);
    const serverData = useServerTorrentData();

    const initialLabelset = useMemo(() => {
        const labels = new Set<string>(config.values.interface.preconfiguredLabels);
        serverData.torrents.forEach((t) => t.labels?.forEach((l: string) => labels.add(l)));

        return Array.from(labels).sort();
    }, [config, serverData.torrents]);

    return (
        <TagsInput
            data={initialLabelset}
            value={props.labels}
            onChange={props.setLabels}
            label={props.inputLabel}
            defaultDropdownOpened={props.initiallyOpened}
            disabled={props.disabled}
            acceptValueOnBlur
        />
    );
}
