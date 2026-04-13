import { Redirect, type Href } from 'expo-router';

const HOME_ROUTE = '/home' as Href;

export default function IndexScreen() {
  return <Redirect href={HOME_ROUTE} />;
}
