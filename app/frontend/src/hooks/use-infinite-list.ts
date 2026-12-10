"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { extractApiErrorMessage } from "@/lib/http-error";

export interface InfiniteListPage<T> {
  data: T[];
  total?: number;
  hasMore?: boolean;
}

export interface UseInfiniteListOptions<T> {
  enabled: boolean;
  pageSize: number;
  getKey: (item: T) => string;
  fetchPage: (page: number, size: number) => Promise<InfiniteListPage<T>>;
  errorFallback: string;
  loadMoreErrorFallback: string;
  formatError?: (error: unknown, fallback: string) => string;
}

export function useInfiniteList<T>({
  enabled,
  pageSize,
  getKey,
  fetchPage,
  errorFallback,
  loadMoreErrorFallback,
  formatError,
}: UseInfiniteListOptions<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const callbacksRef = useRef({
    getKey,
    fetchPage,
    errorFallback,
    loadMoreErrorFallback,
    formatError,
  });

  useEffect(() => {
    callbacksRef.current = {
      getKey,
      fetchPage,
      errorFallback,
      loadMoreErrorFallback,
      formatError,
    };
  }, [getKey, fetchPage, errorFallback, loadMoreErrorFallback, formatError]);

  const itemsRef = useRef<T[]>(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const resolveError = useCallback((err: unknown, fallback: string) => {
    const formatter = callbacksRef.current.formatError;
    if (formatter) {
      return formatter(err, fallback);
    }
    return extractApiErrorMessage(err, { fallback });
  }, []);

  useEffect(() => {
    if (!enabled) return;

    let isMounted = true;
    const loadInitial = async () => {
      setLoading(true);
      setErrorMessage(null);
      setLoadMoreError(null);
      try {
        const res = await callbacksRef.current.fetchPage(1, pageSize);
        if (!isMounted) return;
        const nextItems = Array.isArray(res.data) ? res.data : [];
        const nextTotal =
          typeof res.total === "number" ? res.total : nextItems.length;
        const nextHasMore =
          typeof res.hasMore === "boolean"
            ? res.hasMore
            : nextItems.length === pageSize && nextItems.length < nextTotal;
        setItems(nextItems);
        setTotal(nextTotal);
        setPage(1);
        setHasMore(nextHasMore);
      } catch (err: unknown) {
        if (!isMounted) return;
        setErrorMessage(resolveError(err, callbacksRef.current.errorFallback));
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void loadInitial();
    return () => {
      isMounted = false;
    };
  }, [enabled, pageSize, refreshTick, resolveError]);

  const loadNextPage = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;
    const nextPage = page + 1;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const res = await callbacksRef.current.fetchPage(nextPage, pageSize);
      const nextItems = Array.isArray(res.data) ? res.data : [];
      const keyFn = callbacksRef.current.getKey;
      const currentSeen = new Set(itemsRef.current.map(keyFn));
      const estimatedUniqueCount = nextItems.filter(
        (item) => !currentSeen.has(keyFn(item)),
      ).length;
      const estimatedTotalLoaded =
        itemsRef.current.length + estimatedUniqueCount;

      setItems((prev) => {
        const seen = new Set(prev.map(keyFn));
        const unique = nextItems.filter((item) => !seen.has(keyFn(item)));
        return [...prev, ...unique];
      });

      const nextTotal = typeof res.total === "number" ? res.total : 0;
      const nextHasMore =
        typeof res.hasMore === "boolean"
          ? res.hasMore
          : nextItems.length === pageSize && estimatedTotalLoaded < nextTotal;

      setTotal(nextTotal);
      setPage(nextPage);
      setHasMore(nextHasMore);
    } catch (err: unknown) {
      setLoadMoreError(
        resolveError(err, callbacksRef.current.loadMoreErrorFallback),
      );
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loading, loadingMore, page, pageSize, resolveError]);

  useEffect(() => {
    if (!enabled || loading || !hasMore) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadNextPage();
        }
      },
      { rootMargin: "240px 0px" },
    );

    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [enabled, hasMore, loadNextPage, loading]);

  const reload = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  return {
    items,
    setItems,
    total,
    page,
    hasMore,
    loading,
    loadingMore,
    errorMessage,
    loadMoreError,
    sentinelRef,
    reload,
    loadNextPage,
  };
}
