type EventPosterSource = {
  title: string
  poster_url: string | null
}

export function getEventPosterUrl(event: EventPosterSource) {
  if (event.title === 'Surabaya Mencari Bakat') {
    return '/posters/surabaya-mencari-bakat.png'
  }

  return event.poster_url
}
