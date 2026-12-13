import { Redirect } from 'expo-router'

/** `/` opens the first app, like the web app. */
export default function Index() {
  return <Redirect href="/bookmarks" />
}
