/** BMC / VPC block metadata — shared by Founder canvas UI and notepad previews. */

export const BMC_BLOCKS = [
  { key: 'keyPartners', label: 'Partners' },
  { key: 'keyActivities', label: 'Activities' },
  { key: 'keyResources', label: 'Resources' },
  { key: 'valuePropositions', label: 'Value Prop' },
  { key: 'customerRelationships', label: 'Relationships' },
  { key: 'channels', label: 'Channels' },
  { key: 'customerSegments', label: 'Segments' },
  { key: 'costStructure', label: 'Costs' },
  { key: 'revenueStreams', label: 'Revenue' },
] as const

export type BmcData = Record<string, string>
