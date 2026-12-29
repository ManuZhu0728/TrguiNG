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

import type { TorrentBase, TorrentFile } from "rpc/torrent";

interface TorrentRelation {
    fileCount: number,
    sharedFiles: Map<number, number>,
}

export interface TorrentRelations {
    byId: Map<number, TorrentRelation>,
    incomplete: boolean,
}

export function getTorrentRelations(torrents: TorrentBase[]): TorrentRelations {
    const owners = new Map<string, number[]>();
    const byId = new Map<number, TorrentRelation>();
    let incomplete = false;

    for (const torrent of torrents) {
        const files = torrent.files as TorrentFile[] | undefined;
        // No metadata yet means this torrent has no file paths to compare.
        if (files?.length === 0) continue;
        if (files === undefined || !torrent.downloadDir) {
            incomplete = true;
            continue;
        }

        const id = torrent.id as number;
        const directory = (torrent.downloadDir as string).replaceAll("\\", "/").replace(/\/+$/, "");
        const relation = { fileCount: 0, sharedFiles: new Map<number, number>() };
        byId.set(id, relation);

        for (const file of files) {
            const path = directory + "/" + (file.name as string).replaceAll("\\", "/");
            const previous = owners.get(path);
            // Each torrent is processed in one pass, so a repeat is always the last owner.
            if (previous?.at(-1) === id) continue;
            relation.fileCount++;
            if (previous === undefined) {
                owners.set(path, [id]);
                continue;
            }
            for (const otherId of previous) {
                const other = byId.get(otherId)!.sharedFiles;
                other.set(id, (other.get(id) ?? 0) + 1);
                relation.sharedFiles.set(otherId, (relation.sharedFiles.get(otherId) ?? 0) + 1);
            }
            previous.push(id);
        }
    }
    return { byId, incomplete };
}

export function planRemoval(selected: Set<number>, relations: TorrentRelations | undefined) {
    const keepData: number[] = [];
    const deleteData: number[] = [];
    let unknown = 0;
    for (const id of selected) {
        // A missing file list can hide a reference to any selected torrent.
        const relation = relations?.incomplete ? undefined : relations?.byId.get(id);
        if (relation === undefined) {
            unknown++;
            keepData.push(id);
        } else if (Array.from(relation.sharedFiles.keys()).some((other) => !selected.has(other))) {
            keepData.push(id);
        } else {
            deleteData.push(id);
        }
    }
    return { keepData, deleteData, unknown };
}
