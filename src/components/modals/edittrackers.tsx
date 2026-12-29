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

import { useTranslation } from "react-i18next";
import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ModalState } from "./common";
import { SaveCancelModal, TorrentsNames } from "./common";
import { useForm } from "@mantine/form";
import { useMutateTorrent, useReplaceTrackerHosts, useTorrentTrackers } from "queries";
import { notifications } from "@mantine/notifications";
import { Autocomplete, Button, Grid, LoadingOverlay, SegmentedControl, Text, Textarea, TextInput } from "@mantine/core";
import { ConfigContext } from "config";
import type { TorrentBase, TrackerStats } from "rpc/torrent";
import { useServerRpcVersion, useServerSelectedTorrents, useServerTorrentData } from "rpc/torrent";

// Only capture the host in the authority. Rebuilding a URL can change its port or escape sequences.
const trackerHost = /^([a-z]+:\/\/(?:[^/?#@\s]+@)?)(\[[\da-f:.]+\]|[^:/?#@[\]\s]+)/gim;

function validHost(value: string) {
    const hostname = value.length <= 253 && value.split(".").every((label) => /^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$/i.test(label));
    if (!hostname && !/^\[[\da-f:.]+\]$/i.test(value)) return false;
    try {
        return new URL("http://" + value).hostname !== "";
    } catch {
        return false;
    }
}

function replacements(torrents: TorrentBase[], from: string, to: string) {
    const groups = new Map<string, number[]>();
    let count = 0;
    let urls = 0;
    for (const torrent of torrents) {
        const before = urls;
        const trackerList = (torrent.trackerList as string).replace(trackerHost, (url, prefix: string, host: string) => {
            if (host.toLowerCase() !== from) return url;
            urls++;
            return prefix + to;
        });
        if (urls === before) continue;
        count++;
        const ids = groups.get(trackerList);
        if (ids === undefined) groups.set(trackerList, [torrent.id]);
        else ids.push(torrent.id);
    }
    return { groups, count, urls };
}

export function EditTrackers(props: ModalState) {
    return props.opened ? <TrackerEditor {...props} /> : null;
}

function TrackerEditor(props: ModalState) {
    const { t } = useTranslation();
    const rpcVersion = useServerRpcVersion();
    const config = useContext(ConfigContext);
    const serverData = useServerTorrentData();
    const selected = useServerSelectedTorrents();

    const { data: torrents, isLoading, isError } = useTorrentTrackers(selected, rpcVersion);
    const torrent = torrents?.find((item) => item.id === serverData.current) ?? torrents?.[0];
    const [replace, setReplace] = useState(rpcVersion >= 17 && selected.size > 1);
    const [source, setSource] = useState("");
    const [target, setTarget] = useState("");
    const from = source.trim().toLowerCase();
    const to = target.trim().toLowerCase();
    const hosts = useMemo(() => {
        const domains = new Set<string>();
        if (rpcVersion >= 17) {
            torrents?.forEach((item) => {
                for (const match of (item.trackerList as string).matchAll(trackerHost)) domains.add(match[2].toLowerCase());
            });
        }
        return Array.from(domains).sort();
    }, [torrents, rpcVersion]);
    const { groups, count, urls } = useMemo(() => replacements(replace ? torrents ?? [] : [], from, to),
        [replace, torrents, from, to]);
    const targetError = from === to
        ? t("editTrackers.same")
        : validHost(to) ? undefined : t("editTrackers.invalid");
    const disabled = isError || torrent === undefined || (replace && (targetError !== undefined || urls === 0));

    const form = useForm({ initialValues: { trackerList: "" } });

    const { setValues } = form;
    useEffect(() => {
        if (torrent === undefined) return;
        setValues({
            trackerList: rpcVersion >= 17
                ? torrent.trackerList
                : torrent.trackerStats.map((s: TrackerStats) => s.announce).join("\n"),
        });
    }, [rpcVersion, setValues, torrent]);

    const { mutate } = useMutateTorrent();
    const { mutateAsync: replaceHosts } = useReplaceTrackerHosts();

    const onSave = useCallback(() => {
        if (disabled || torrent === undefined) return;
        const onError = () => {
            notifications.show({
                message: t("editTrackers.errorUpdatingTorrent"),
                color: "red",
            });
        };
        if (replace) {
            const id = notifications.show({
                message: t("editTrackers.updating", { torrents: count }),
                loading: true,
                autoClose: false,
            });
            void replaceHosts(groups).then((failed) => {
                notifications.update({
                    id,
                    message: failed === 0
                        ? t("editTrackers.updated", { torrents: count })
                        : t("editTrackers.failed", { torrents: count - failed, failed }),
                    color: failed === 0 ? "green" : "red",
                    loading: false,
                    autoClose: true,
                });
            });
            props.close();
            return;
        }
        const dedupedTrackers: string[] = [];
        for (const tracker of form.values.trackerList.split("\n")) {
            if (tracker !== "" && dedupedTrackers.includes(tracker)) continue;
            if (tracker === "" && dedupedTrackers.length === 0) continue;
            if (tracker === "" && dedupedTrackers[dedupedTrackers.length - 1] === "") continue;
            dedupedTrackers.push(tracker);
        }
        let toAdd;
        let toRemove;
        if (rpcVersion < 17) {
            const trackers = dedupedTrackers.filter((s) => s !== "");
            const currentTrackers = Object.fromEntries(
                torrent.trackerStats.map((s: TrackerStats) => [s.announce, s.id]));

            toAdd = trackers.filter((t) => !Object.prototype.hasOwnProperty.call(currentTrackers, t));
            toRemove = (torrent.trackerStats as TrackerStats[])
                .filter((s: TrackerStats) => !trackers.includes(s.announce))
                .map((s: TrackerStats) => s.id as number);
            if (toAdd.length === 0) toAdd = undefined;
            if (toRemove.length === 0) toRemove = undefined;
        }
        mutate(
            {
                torrentIds: [...selected],
                fields: {
                    trackerList: dedupedTrackers.join("\n"),
                    trackerAdd: toAdd,
                    trackerRemove: toRemove,
                },
            },
            { onError },
        );
        props.close();
    }, [disabled, replace, groups, count, replaceHosts, torrent, rpcVersion, mutate, selected, form.values, props, t]);

    const addDefaultTrackers = useCallback(() => {
        let list = form.values.trackerList;
        if (!list.endsWith("\n")) list += "\n";
        list += config.values.interface.defaultTrackers.join("\n");
        form.setFieldValue("trackerList", list);
    }, [config, form]);

    return <SaveCancelModal
        opened
        size="lg"
        onClose={props.close}
        onSave={onSave}
        saveDisabled={disabled}
        centered
        title={t("editTrackers.editTorrentTrackers")}
    >
        <LoadingOverlay visible={isLoading} />
        <TorrentsNames />
        {rpcVersion >= 17 && <SegmentedControl
            fullWidth
            my="sm"
            value={replace ? "replace" : "list"}
            onChange={(value) => { setReplace(value === "replace"); }}
            data={[
                { value: "replace", label: t("editTrackers.replace") },
                { value: "list", label: t("editTrackers.list") },
            ]}
        />}
        {isError
            ? <Text c="red">{t("editTrackers.loadError")}</Text>
            : replace
                ? <>
                    <Autocomplete
                        label={t("editTrackers.from")}
                        data={hosts}
                        value={source}
                        onChange={setSource}
                    />
                    <TextInput
                        label={t("editTrackers.to")}
                        value={target}
                        onChange={(event) => { setTarget(event.currentTarget.value); }}
                        error={to !== "" && targetError}
                        autoComplete="off"
                    />
                    <Text size="sm" c="dimmed" mt="sm">{t("editTrackers.replaceHint")}</Text>
                    <Text fw={500}>{t("editTrackers.matches", { torrents: count, urls })}</Text>
                </>
                : <Grid align="center">
                    {selected.size > 1 && <Grid.Col>
                        <Text c="orange">{t("editTrackers.overwriteHint")}</Text>
                    </Grid.Col>}
                    <Grid.Col span={8}>
                        <Text>{t("editTrackers.trackerListHint")}</Text>
                    </Grid.Col>
                    <Grid.Col span={4}>
                        <Button onClick={addDefaultTrackers}>{t("editTrackers.addDefaultList")}</Button>
                    </Grid.Col>
                    <Grid.Col>
                        <Textarea
                            minRows={10}
                            maxRows={10}
                            autosize
                            {...form.getInputProps("trackerList")}
                        />
                    </Grid.Col>
                </Grid>}
    </SaveCancelModal>;
}
