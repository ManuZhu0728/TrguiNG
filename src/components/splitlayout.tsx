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

import { Box } from "@mantine/core";
import type { SplitType } from "config";
import { ConfigContext } from "config";
import React, { useCallback, useContext } from "react";
import Split from "react-split";
import classes from "./splitlayout.module.css";

interface SplitLayoutProps {
    mainSplit: SplitType,
    left: React.ReactNode | undefined,
    right: React.ReactNode,
    bottom: React.ReactNode | undefined,
}

// The sidebar spans the full height, with details below the torrent list only.
export function SplitLayout({ mainSplit, left, right, bottom }: SplitLayoutProps) {
    const config = useContext(ConfigContext);
    const sidebar = mainSplit === "sidebar";
    const filterSash = sidebar ? "sidebar" : "horizontal";
    const detailsDirection = sidebar ? "vertical" : mainSplit;

    const onVerticalDragEnd = useCallback((sizes: [number, number]) => {
        config.setSashSizes("vertical", sizes);
    }, [config]);
    const onHorizontalDragEnd = useCallback((sizes: [number, number]) => {
        config.setSashSizes(filterSash, sizes);
    }, [config, filterSash]);

    const withFilters = (content: React.ReactNode) => left === undefined
        ? content
        : <Split
            direction="horizontal"
            sizes={config.getSashSizes(filterSash)}
            snapOffset={0}
            gutterSize={6}
            className="split-horizontal"
            onDragEnd={onHorizontalDragEnd}
        >
            {left}
            {content}
        </Split>;

    const withDetails = (content: React.ReactNode) => bottom === undefined
        ? content
        : <Split
            direction={detailsDirection}
            sizes={config.getSashSizes("vertical")}
            snapOffset={0}
            gutterSize={6}
            className={`split-${detailsDirection}`}
            onDragEnd={onVerticalDragEnd}
        >
            {content}
            {bottom}
        </Split>;

    return (
        <Box className={classes.splitLayoutContainer}>
            {sidebar ? withFilters(withDetails(right)) : withDetails(withFilters(right))}
        </Box>
    );
}
