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
import { Box, SegmentedControl, Text } from "@mantine/core";
import type { ModalState } from "./common";
import { SaveCancelModal, TorrentLabels, TorrentsNames } from "./common";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type TorrentMutationVariables, useMutateTorrent } from "queries";
import { notifications } from "@mantine/notifications";
import { type Torrent, useServerRpcVersion, useServerSelectedTorrents, useServerTorrentData } from "rpc/torrent";

type LabelMode = "append" | "remove" | "replace";

function labelUpdates(torrents: Torrent[], mode: LabelMode, labels: string[]) {
    const groups = new Map<string, TorrentMutationVariables>();
    for (const torrent of torrents) {
        const current = (torrent.labels ?? []) as string[];
        let next = labels;
        if (mode === "append") next = Array.from(new Set([...current, ...labels]));
        if (mode === "remove") next = current.filter((label) => !labels.includes(label));
        if (current.length === next.length && next.every((label) => current.includes(label))) continue;

        const key = JSON.stringify([...next].sort());
        const group = groups.get(key);
        if (group === undefined) {
            groups.set(key, { torrentIds: [torrent.id], fields: { labels: next } });
        } else {
            group.torrentIds.push(torrent.id);
        }
    }
    return Array.from(groups.values());
}

export function EditLabelsModal(props: ModalState) {
    const { t } = useTranslation();
    const { opened, close } = props;
    const serverData = useServerTorrentData();
    const serverSelected = useServerSelectedTorrents();
    const rpcVersion = useServerRpcVersion();
    const [labels, setLabels] = useState<string[]>([]);
    const [mode, setMode] = useState<LabelMode>("append");
    const [multiple, setMultiple] = useState(false);
    const selected = useMemo(() => opened
        ? serverData.torrents.filter((torrent) => serverSelected.has(torrent.id))
        : [], [opened, serverData.torrents, serverSelected]);

    const changeMode = useCallback((value: LabelMode) => {
        setMode(value);
        setLabels(value === "replace"
            ? Array.from(new Set(selected.flatMap((torrent) => (torrent.labels ?? []) as string[])))
            : []);
    }, [selected]);

    const wasOpened = useRef(false);
    useEffect(() => {
        if (opened && !wasOpened.current) {
            const batch = serverSelected.size > 1;
            setMultiple(batch);
            changeMode(batch ? "append" : "replace");
        }
        wasOpened.current = opened;
    }, [changeMode, opened, serverSelected.size]);

    const { mutate } = useMutateTorrent();

    const onSave = useCallback(() => {
        if (rpcVersion < 16) {
            notifications.show({
                title: t("editLabels.canNotSetLabels"),
                message: t("editLabels.requiresTransmission3"),
                color: "red",
            });
            close();
            return;
        }
        const updates = labelUpdates(selected, mode, labels);
        if (updates.length === 0) {
            close();
            return;
        }
        mutate(
            updates.length === 1 ? updates[0] : updates,
            {
                onSuccess: () => {
                    notifications.show({
                        message: t("editLabels.labelsUpdated"),
                        color: "green",
                    });
                },
                onError: (error) => {
                    notifications.show({
                        title: t("editLabels.failedToUpdateLabels"),
                        message: String(error),
                        color: "red",
                    });
                },
            },
        );
        close();
    }, [rpcVersion, mutate, selected, mode, labels, close, t]);

    return <>
        {props.opened
            && <SaveCancelModal
                opened={props.opened}
                size="lg"
                onClose={props.close}
                onSave={onSave}
                saveDisabled={selected.length === 0}
                centered
                title={t("editLabels.editTorrentLabels")}
            >
                {rpcVersion < 16
                    ? <Text color="red" fz="lg">{t("editLabels.requiresTransmission3")}</Text>
                    : <>
                        <Text mb="md">{multiple ? t(`editLabels.${mode}Hint`) : t("editLabels.enterNewLabelsFor")}</Text>
                        <TorrentsNames />
                        {multiple && <SegmentedControl
                            fullWidth
                            my="sm"
                            value={mode}
                            onChange={(value) => { changeMode(value as LabelMode); }}
                            data={[
                                { value: "append", label: t("editLabels.append") },
                                { value: "remove", label: t("editLabels.remove") },
                                { value: "replace", label: t("editLabels.replace") },
                            ]}
                        />}
                    </>}
                <Box mih="17rem">
                    <TorrentLabels
                        labels={labels}
                        setLabels={setLabels}
                        disabled={rpcVersion < 16}
                        initiallyOpened
                    />
                </Box>
            </SaveCancelModal>}
    </>;
}
