// invitationsPerDay counts invitations sent in the last 24 hours that nobody accepted: mail to strangers, like
// contact requests. pendingInvitations is the plugin's invitationLimit, per team.
export const TEAM_RULES = {
  nameMax: 80,
  members: 50,
  pendingInvitations: 20,
  invitationsPerDay: 20,
  invitationDays: 7,
} as const
