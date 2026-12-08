"use client";

import { Component, type ReactNode } from "react";

/**
 * Renders `fallback` when a texture fails to load (e.g. a user image that was
 * deleted), so one broken picture doesn't take down the whole scene.
 */
export default class ImageFallbackBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
