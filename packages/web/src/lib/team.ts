import { api, json } from '@/lib/api'

const team = api.api.team

export async function fetchTeam() {
  return (await json(await team.$get())).team
}

export type TeamView = NonNullable<Awaited<ReturnType<typeof fetchTeam>>>

export async function createTeam(name: string) {
  return json(await team.$post({
    json: { name },
  }))
}

export async function renameTeam(name: string) {
  return json(await team.$patch({
    json: { name },
  }))
}

export async function deleteTeam() {
  return json(await team.$delete())
}

export async function leaveTeam() {
  return json(await team.leave.$post())
}

export async function removeMember(id: string) {
  return json(await team.members[':id'].$delete({
    param: { id },
  }))
}

export async function inviteToTeam(email: string) {
  return json(await team.invitations.$post({
    json: { email },
  }))
}

export async function cancelInvitation(id: string) {
  return json(await team.invitations[':id'].$delete({
    param: { id },
  }))
}

export async function fetchInvitation(id: string) {
  return json(await team.invitations[':id'].$get({
    param: { id },
  }))
}

export async function answerInvitation(id: string, accept: boolean) {
  const invitation = team.invitations[':id']
  const param = {
    param: { id },
  }
  return accept
    ? json(await invitation.accept.$post(param))
    : json(await invitation.decline.$post(param))
}
