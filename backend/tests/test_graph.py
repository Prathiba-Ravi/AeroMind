import networkx as nx
import pytest

from app.domain.graph import ShortestPath, dijkstra


def test_dijkstra_matches_networkx_for_all_node_pairs() -> None:
    graph = {
        "A": [("B", 7), ("C", 2)],
        "B": [("C", 1), ("D", 5)],
        "C": [("B", 2), ("D", 8), ("E", 10)],
        "D": [("E", 2)],
        "E": [],
        "isolated": [],
    }
    reference = nx.DiGraph()
    for source, edges in graph.items():
        reference.add_node(source)
        reference.add_weighted_edges_from((source, target, weight) for target, weight in edges)

    for source in graph:
        for target in graph:
            actual = dijkstra(graph, source, target)
            if nx.has_path(reference, source, target):
                assert actual is not None
                assert actual.cost == nx.shortest_path_length(
                    reference,
                    source,
                    target,
                    weight="weight",
                    method="dijkstra",
                )
                assert actual.nodes[0] == source
                assert actual.nodes[-1] == target
            else:
                assert actual is None


def test_dijkstra_returns_zero_cost_for_same_source_and_target() -> None:
    assert dijkstra({}, "A", "A") == ShortestPath(nodes=("A",), cost=0)


@pytest.mark.parametrize("weight", [-1, float("inf"), float("nan"), True])
def test_dijkstra_rejects_invalid_weights(weight: float) -> None:
    with pytest.raises(ValueError, match="finite, non-negative"):
        dijkstra({"A": [("B", weight)]}, "A", "B")


def test_dijkstra_rejects_unreachable_target() -> None:
    assert dijkstra({"A": []}, "A", "B") is None
