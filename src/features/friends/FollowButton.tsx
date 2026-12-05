import { Button } from '@/components/ui/button'
import { useMyFollows, useToggleFollow } from './api'

export function FollowButton({ userId }: { userId: string }) {
  const { data } = useMyFollows()
  const toggle = useToggleFollow()
  const following = data?.following.has(userId) ?? false
  const followsMe = data?.followers.has(userId) ?? false
  return (
    <Button
      size="sm"
      variant={following ? 'secondary' : 'primary'}
      disabled={toggle.isPending || !data}
      onClick={() => toggle.mutate({ userId, follow: !following })}
    >
      {following ? 'Following' : followsMe ? 'Follow back' : 'Follow'}
    </Button>
  )
}
