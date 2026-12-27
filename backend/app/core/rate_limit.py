import math
from collections import deque
from threading import Lock
from time import monotonic
from uuid import UUID


class PerUserRateLimiter:
    def __init__(self, requests: int, window_seconds: int) -> None:
        if requests < 1 or window_seconds < 1:
            raise ValueError("Rate-limit requests and window must be positive")
        self._requests = requests
        self._window_seconds = window_seconds
        self._request_times: dict[UUID, deque[float]] = {}
        self._checks = 0
        self._lock = Lock()

    def check(self, user_id: UUID) -> int | None:
        now = monotonic()
        cutoff = now - self._window_seconds
        with self._lock:
            self._checks += 1
            self._prune_user(user_id, cutoff)
            if self._checks % 256 == 0:
                for tracked_user_id in tuple(self._request_times):
                    self._prune_user(tracked_user_id, cutoff)

            request_times = self._request_times.get(user_id)
            if request_times is None:
                request_times = deque()
                self._request_times[user_id] = request_times
            if len(request_times) >= self._requests:
                return max(1, math.ceil(self._window_seconds - (now - request_times[0])))
            request_times.append(now)
            return None

    def _prune_user(self, user_id: UUID, cutoff: float) -> None:
        request_times = self._request_times.get(user_id)
        if request_times is None:
            return
        while request_times and request_times[0] <= cutoff:
            request_times.popleft()
        if not request_times:
            del self._request_times[user_id]
