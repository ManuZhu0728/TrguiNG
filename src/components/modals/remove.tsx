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
import { Button, Checkbox, Divider, Group, Text } from "@mantine/core";
import type { ModalState } from "./common";
import { HkModal, TorrentsNames } from "./common";
import React, { useContext, useEffect, useState } from "react";
import { useRemoveTorrents, useTorrentRelations } from "queries";
import { planRemoval } from "torrentRelations";
import { notifications } from "@mantine/notifications";
import { useServerSelectedTorrents } from "rpc/torrent";
import { ConfigContext } from "config";

interface RemoveModalProps extends ModalState {
    preselectDeleteData: boolean,
}

export function RemoveModal(props: RemoveModalProps) {
    const { t } = useTranslation();
    const config = useContext(ConfigContext);
    const serverSelected = useServerSelectedTorrents();
    const [mode, setMode] = useState<"keep" | "delete" | "unshared">("keep");
    const guarded = mode === "unshared";
    const relations = useTorrentRelations(props.opened && guarded);
    const checking = guarded && (relations.isLoading || relations.isFetching);
    const plan = guarded ? planRemoval(serverSelected, relations.isError ? undefined : relations.data) : undefined;
    const deletesData = mode === "delete" || (plan?.deleteData.length ?? 0) > 0;

    useEffect(() => {
        const settings = config.values.interface;
        const deleteData = settings.deleteTorrentData === "remember selection"
            ? settings.deleteTorrentDataSelection
            : settings.deleteTorrentData === "default on";
        setMode(props.opened && (props.preselectDeleteData || deleteData) ? "delete" : "keep");
    }, [config, props.opened, props.preselectDeleteData]);

    const remove = useRemoveTorrents();

    const onDelete = () => {
        const settings = config.values.interface;
        if (settings.deleteTorrentData === "remember selection" && (!props.preselectDeleteData || mode !== "delete")) {
            settings.deleteTorrentDataSelection = mode === "delete";
        }
        const ids = Array.from(serverSelected);
        remove(
            plan ?? { keepData: mode === "keep" ? ids : [], deleteData: mode === "delete" ? ids : [] },
            {
                onError: (e) => {
                    console.error("Error removing torrents", e);
                    notifications.show({
                        message: t("remove.errorRemoving"),
                        color: "red",
                    });
                },
            },
        );
        props.close();
    };

    return (
        <HkModal
            opened={props.opened}
            onClose={props.close}
            title={t("remove.title")}
            centered
            size="lg"
        >
            <Divider my="sm" />
            <Text mb="md">{t("remove.confirmation")}</Text>
            <TorrentsNames />
            <Checkbox
                label={t("remove.deleteData")}
                checked={mode === "delete"}
                onChange={(event) => {
                    setMode(event.currentTarget.checked ? "delete" : "keep");
                }}
                mt="lg"
            />
            <Checkbox
                label={t("remove.deleteUnshared")}
                checked={guarded}
                onChange={(event) => {
                    setMode(event.currentTarget.checked ? "unshared" : "keep");
                }}
                my="sm"
            />
            {plan !== undefined && (checking
                ? <Text size="sm">{t("relations.checking")}</Text>
                : <>
                    <Text size="sm">
                        {t("remove.summary", {
                            total: serverSelected.size, keep: plan.keepData.length, deleted: plan.deleteData.length,
                        })}
                    </Text>
                    {plan.unknown > 0 && <Text size="sm" c="orange">{t("remove.unknown", { total: plan.unknown })}</Text>}
                </>)}
            <Divider my="sm" />
            <Group justify="center" gap="md">
                <Button
                    onClick={onDelete}
                    disabled={checking || serverSelected.size === 0}
                    variant="filled"
                    color="red"
                    data-autofocus
                >
                    {deletesData ? t("remove.delete") : t("remove.remove")}
                </Button>
                <Button onClick={props.close} variant="light">{t("remove.cancel")}</Button>
            </Group>
        </HkModal>
    );
}
