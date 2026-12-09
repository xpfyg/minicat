"""Opaque-box E2E test library for kurocat desktop app."""

from .kurocat_driver import KurocatDriver, KurocatInfraError, KurocatTestFailure

__all__ = ["KurocatDriver", "KurocatInfraError", "KurocatTestFailure"]
