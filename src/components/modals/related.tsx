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

import React from "react";
import { Anchor, Table, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useServerTorrentData, type Torrent } from "rpc/torrent";
import type { TorrentRelations } from "torrentRelations";
import { HkModal } from "./common";

export function RelatedTorrentsModal(props: {
    torrentId: number,
    relations?: TorrentRelations,
    checking: boolean,
    locate: (torrent: Torrent) => void,
    close: () => void,
}) {
    const { t } = useTranslation();
    const { torrents } = useServerTorrentData();
    const current = torrents.find((torrent) => torrent.id === props.torrentId);
    const relation = props.relations?.byId.get(props.torrentId);

    function content() {
        if (props.checking) return t("relations.checking");
        if (relation === undefined) return t("relations.unavailable");
        if (relation.sharedFiles.size === 0) return props.relations?.incomplete ? t("relations.unavailable") : t("relations.exclusive");

        const related = torrents.filter((torrent) => relation.sharedFiles.has(torrent.id));
        return <Table>
            <Table.Thead>
                <Table.Tr>
                    <Table.Th>{t("torrents.columns.name")}</Table.Th>
                    <Table.Th>{t("torrents.columns.tracker")}</Table.Th>
                    <Table.Th>{t("filters.sections.CrossSeed")}</Table.Th>
                </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
                {related.map((torrent) => {
                    const count = relation.sharedFiles.get(torrent.id);
                    const full = count === relation.fileCount && count === props.relations?.byId.get(torrent.id)?.fileCount;
                    return <Table.Tr key={torrent.id}>
                        <Table.Td>
                            <Anchor
                                component="button"
                                size="sm"
                                ta="left"
                                onClick={() => { props.locate(torrent); }}
                            >
                                {torrent.name}
                            </Anchor>
                        </Table.Td>
                        <Table.Td>{torrent.cachedMainTracker}</Table.Td>
                        <Table.Td style={{ whiteSpace: "nowrap" }}>{full ? t("relations.full") : t("relations.partial")}</Table.Td>
                    </Table.Tr>;
                })}
            </Table.Tbody>
        </Table>;
    }

    return <HkModal
        opened
        onClose={props.close}
        title={t("relations.view")}
        centered
        size="lg"
    >
        <div style={{ overflowWrap: "anywhere" }}>
            <Text fw={500}>{current?.name}</Text>
            <Text c="dimmed" size="sm" mb="sm">{current?.cachedMainTracker}</Text>
            {props.relations?.incomplete && <Text c="orange" size="sm">{t("relations.incomplete")}</Text>}
            {content()}
        </div>
    </HkModal>;
}
