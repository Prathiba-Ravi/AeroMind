from collections.abc import Hashable, Iterable, Mapping
from dataclasses import dataclass
from heapq import heappop, heappush
from itertools import count
from math import inf, isfinite


@dataclass(frozen=True)
class ShortestPath[Node: Hashable]:
    nodes: tuple[Node, ...]
    cost: float


def dijkstra[Node: Hashable](
    graph: Mapping[Node, Iterable[tuple[Node, int | float]]],
    source: Node,
    target: Node,
) -> ShortestPath[Node] | None:
    normalized_graph: dict[Node, tuple[tuple[Node, float], ...]] = {}
    for node, edges in graph.items():
        normalized_edges = []
        for neighbor, weight in edges:
            if (
                isinstance(weight, bool)
                or not isinstance(weight, (int, float))
                or not isfinite(weight)
                or weight < 0
            ):
                raise ValueError("Dijkstra requires finite, non-negative numeric edge weights")
            normalized_edges.append((neighbor, float(weight)))
        normalized_graph[node] = tuple(normalized_edges)

    distances = {source: 0.0}
    previous: dict[Node, Node] = {}
    queue = [(0.0, 0, source)]
    order = count(1)

    while queue:
        distance, _, current = heappop(queue)
        if distance > distances.get(current, inf):
            continue
        if current == target:
            break
        for neighbor, weight in normalized_graph.get(current, ()):
            candidate = distance + weight
            if candidate < distances.get(neighbor, inf):
                distances[neighbor] = candidate
                previous[neighbor] = current
                heappush(queue, (candidate, next(order), neighbor))

    if target not in distances:
        return None

    path = [target]
    while path[-1] != source:
        path.append(previous[path[-1]])
    path.reverse()
    return ShortestPath(nodes=tuple(path), cost=distances[target])


__all__ = ["ShortestPath", "dijkstra"]
