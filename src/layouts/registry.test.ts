import { describe, expect, it } from 'vitest';
import {
  hasRegisteredLayout,
  resolveJournalLayout,
  resolveSectionLayoutKind,
  sectionsSupportingLayout,
} from '@/layouts/registry';

describe('layout registry', () => {
  it('classic is registered for every section', () => {
    expect(hasRegisteredLayout('journal', 'classic')).toBe(true);
    expect(hasRegisteredLayout('portfolio', 'classic')).toBe(true);
    expect(hasRegisteredLayout('whaleMonitor', 'classic')).toBe(true);
  });

  it('journal has the four extra layouts', () => {
    expect(hasRegisteredLayout('journal', 'pult')).toBe(true);
    expect(hasRegisteredLayout('journal', 'risk')).toBe(true);
    expect(hasRegisteredLayout('journal', 'feed')).toBe(true);
    expect(hasRegisteredLayout('journal', 'terminal')).toBe(true);
  });

  it('other sections fall back to classic for non-classic layouts', () => {
    const r = resolveSectionLayoutKind('portfolio', 'pult');
    expect(r.layout).toBe('classic');
    expect(r.fallback).toBe(true);
    expect(hasRegisteredLayout('analytics', 'terminal')).toBe(false);
    expect(sectionsSupportingLayout('pult')).toEqual(['journal']);
    expect(sectionsSupportingLayout('classic').length).toBeGreaterThan(10);
  });

  it('classic journal loader is null (eager classic)', () => {
    expect(resolveJournalLayout('classic')).toBeNull();
    expect(resolveJournalLayout('pult')).not.toBeNull();
  });

  it('gold-dashboard is app-wide chrome without journal override', () => {
    expect(hasRegisteredLayout('journal', 'gold-dashboard')).toBe(true);
    expect(hasRegisteredLayout('portfolio', 'gold-dashboard')).toBe(true);
    expect(hasRegisteredLayout('dashboard', 'gold-dashboard')).toBe(true);
    expect(resolveJournalLayout('gold-dashboard')).toBeNull();
    expect(sectionsSupportingLayout('gold-dashboard').length).toBe(
      sectionsSupportingLayout('classic').length,
    );
  });

  it('dashboard mosaic section resolves under classic and journal layouts', () => {
    // App router mounts GoldDashboardView for view=dashboard without a section host;
    // registry still treats classic / gold-dashboard as app-wide.
    expect(hasRegisteredLayout('dashboard', 'classic')).toBe(true);
    expect(hasRegisteredLayout('dashboard', 'gold-dashboard')).toBe(true);
    expect(resolveSectionLayoutKind('dashboard', 'pult')).toEqual({
      layout: 'classic',
      fallback: true,
    });
  });
});
