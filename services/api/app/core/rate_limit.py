import time
from collections import defaultdict, deque
from typing import Deque, Dict

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import settings


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Simple sliding-window per-client rate limiter."""

    def __init__(self, app, max_per_minute: int = settings.RATE_LIMIT_PER_MINUTE):
        super().__init__(app)
        self.max_per_minute = max_per_minute
        self.window = 60.0
        self.hits: Dict[str, Deque[float]] = defaultdict(deque)

    async def dispatch(self, request: Request, call_next):
        if request.url.path in ("/api/v1/health", "/docs", "/openapi.json"):
            return await call_next(request)
        client_ip = request.client.host if request.client else "unknown"
        now = time.monotonic()
        bucket = self.hits[client_ip]
        while bucket and now - bucket[0] > self.window:
            bucket.popleft()
        if len(bucket) >= self.max_per_minute:
            return JSONResponse(
                status_code=429,
                content={
                    "detail": "Rate limit exceeded. Please wait before making more requests.",
                    "limit_per_minute": self.max_per_minute,
                },
                headers={"Retry-After": "15"},
            )
        bucket.append(now)
        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(self.max_per_minute)
        response.headers["X-RateLimit-Remaining"] = str(
            max(0, self.max_per_minute - len(bucket))
        )
        return response
