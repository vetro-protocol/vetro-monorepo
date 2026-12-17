import { type KeyboardEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  VictoryVoronoiContainer,
  type VictoryVoronoiContainerProps,
  VoronoiHelpers,
} from "victory";

export type ChartPoint = {
  _voronoiX: number;
  _voronoiY: number;
  _x: number;
  childName?: string;
  x: number;
  y: number;
};

type Props = VictoryVoronoiContainerProps & {
  activePoints?: ChartPoint[];
  describe?: (points: ChartPoint[]) => string;
  labelledBy: string;
  scale?: { x: (value: number) => number; y: { range: () => number[] } };
};

function getPointGroups(props: Omit<Props, "labelledBy">) {
  const groups = new Map<string, ChartPoint[]>();
  for (const point of VoronoiHelpers.getDatasets(props) as ChartPoint[]) {
    const key = `${point._voronoiX}:${point._voronoiY}`;
    groups.set(key, [...(groups.get(key) ?? []), point]);
  }
  return [...groups.values()].sort((a, b) => a[0]._voronoiX - b[0]._voronoiX);
}

function getNextIndex({
  index,
  key,
  lastIndex,
}: {
  index: number;
  key: string;
  lastIndex: number;
}) {
  switch (key) {
    case "ArrowDown":
    case "ArrowLeft":
      return Math.max(index - 1, 0);
    case "ArrowRight":
    case "ArrowUp":
      return Math.min(index + 1, lastIndex);
    case "End":
      return lastIndex;
    case "Home":
      return 0;
    default:
      return null;
  }
}

export function ChartContainer({ describe, labelledBy, ...props }: Props) {
  const { t } = useTranslation();
  const hintId = useId();
  const [keyboardIndex, setKeyboardIndex] = useState<number>();
  const groups = getPointGroups(props);
  const lastIndex = Math.max(groups.length - 1, 0);
  const selectedIndex = Math.min(keyboardIndex ?? lastIndex, lastIndex);
  const selectedPoints = groups[selectedIndex] ?? [];
  const isKeyboardActive =
    keyboardIndex !== undefined && selectedPoints.length > 0;

  const describePoints =
    describe ??
    ((points: ChartPoint[]) =>
      points.map((datum) => props.labels?.({ datum })).join(", "));

  const onKeyDown = function (event: KeyboardEvent) {
    if (event.key === "Escape") {
      setKeyboardIndex(undefined);
      return;
    }
    const nextIndex = getNextIndex({
      index: selectedIndex,
      key: event.key,
      lastIndex,
    });
    if (nextIndex === null) {
      return;
    }
    event.preventDefault();
    setKeyboardIndex(nextIndex);
  };

  const getMousePosition = function (points: ChartPoint[]) {
    const yRange = props.scale?.y.range() ?? [0, 0];
    return {
      x: props.scale?.x(points[0]._x) ?? 0,
      y: (yRange[0] + yRange[1]) / 2,
    };
  };

  return (
    <div
      aria-describedby={hintId}
      aria-labelledby={labelledBy}
      aria-valuemax={lastIndex}
      aria-valuemin={0}
      aria-valuenow={selectedIndex}
      aria-valuetext={
        selectedPoints.length > 0 ? describePoints(selectedPoints) : undefined
      }
      className="size-full rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
      onBlur={() => setKeyboardIndex(undefined)}
      onKeyDown={onKeyDown}
      onPointerMove={() => setKeyboardIndex(undefined)}
      role="slider"
      tabIndex={0}
    >
      <span hidden id={hintId}>
        {t("common.charts.keyboard-hint")}
      </span>
      <VictoryVoronoiContainer
        {...props}
        {...(isKeyboardActive && {
          activePoints: selectedPoints,
          mousePosition: getMousePosition(selectedPoints),
        })}
      />
    </div>
  );
}

ChartContainer.role = VictoryVoronoiContainer.role;
ChartContainer.defaultEvents = VictoryVoronoiContainer.defaultEvents;
