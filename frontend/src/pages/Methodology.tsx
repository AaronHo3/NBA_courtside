import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { SystemMenu } from '@/components/game/SystemMenu'
import { PageHeader } from '@/components/layout/PageHeader'
import { CoverageMatrix } from './methodology/CoverageMatrix'
import { DataStatus } from './methodology/DataStatus'
import { MetricCatalog } from './methodology/MetricCatalog'
import { MatchupsSection, MissingDataSection, RankingsSection, RatingsSection, ShootingSection, TrendsSection, ThresholdsSection, UncertaintySection } from './methodology/MethodsSections'
import { DemoSection, LimitationsSection, MeasurementsSection } from './methodology/ProvenanceSections'
import { SECTIONS } from './methodology/sections'
import { useActiveSection } from '@/components/game/useActiveSection'
import { SourcesTable } from './methodology/SourcesTable'
import { VideoCoverageSection } from './methodology/VideoCoverageSection'

const SECTION_IDS = SECTIONS.map((s) => s.id)

export default function Methodology() {
  const { hash } = useLocation()
  const active = useActiveSection(SECTION_IDS)
  // Lazy routes mount after the browser's native hash jump; scroll once the sections exist.
  useEffect(() => {
    if (!hash) return
    const el = document.getElementById(hash.slice(1))
    el?.scrollIntoView({ block: 'start' })
  }, [hash])

  return (
    <>
      <PageHeader title="Where the numbers come from" lede="Data status, coverage, sources, metric definitions and the rules behind each view. Mirrored in docs/METHODOLOGY.md and docs/LIMITATIONS.md." />
      <SystemMenu label="On this page" items={SECTIONS} activeId={active}>
        <div className="flex min-w-0 flex-col gap-4">
          <DataStatus />
          <CoverageMatrix />
          <SourcesTable />
          <MetricCatalog />
          <ThresholdsSection />
          <MissingDataSection />
          <UncertaintySection />
          <ShootingSection />
          <MatchupsSection />
          <RankingsSection />
          <RatingsSection />
          <TrendsSection />
          <MeasurementsSection />
          <DemoSection />
          <VideoCoverageSection />
          <LimitationsSection />
        </div>
      </SystemMenu>
    </>
  )
}
