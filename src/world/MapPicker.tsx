import { useEffect, useState } from 'react'
import { MAP_IDS, WORLD_MAPS } from '../../shared/world/maps.ts'
import type { MapId } from '../../shared/world/maps.ts'
import { useText } from '../i18n/store.ts'
import type { CountryCode } from '../../shared/world/rules.ts'
import type { MapGeometry } from './geometry.ts'
import type { LoadMap } from './loadMap.ts'
import type { CountryState } from './view.ts'
import { WorldMini } from './WorldMini.tsx'
import './MapPicker.css'

interface MapPickerProps {
  value: MapId
  onChange: (map: MapId) => void
  load: LoadMap
}

/** Nobody plays on a tile's map: every country has the colour of an easy one. */
const NOBODY: ReadonlyMap<CountryCode, CountryState> = new Map()

/**
 * "Kaart" at the top of Nieuwe wereld (issue #181): a tile per map, side by side, with a small
 * picture of the map, its name and its number of countries. The picture is decoration: the words
 * say which map it is. Until a map's drawing is there, its tile shows an empty frame.
 */
export function MapPicker({ value, onChange, load }: MapPickerProps) {
  const t = useText()
  const [drawn, setDrawn] = useState<Partial<Record<MapId, MapGeometry>>>({})

  useEffect(() => {
    let current = true
    for (const id of MAP_IDS) {
      load(id).then(
        (geometry) => {
          if (current) setDrawn((was) => ({ ...was, [id]: geometry }))
        },
        // Without the picture the tile still says which map it is.
        () => undefined,
      )
    }
    return () => {
      current = false
    }
  }, [load])

  return (
    <fieldset className="map-picker">
      <legend>{t('world.setup.map')}</legend>
      <div className="map-tiles">
        {MAP_IDS.map((id) => {
          const geometry = drawn[id]
          return (
            <button
              key={id}
              type="button"
              className="map-tile"
              aria-pressed={value === id}
              onClick={() => {
                onChange(id)
              }}
            >
              <span className="map-tile-picture" aria-hidden="true">
                {geometry && <WorldMini geometry={geometry} states={NOBODY} />}
              </span>
              {/* The spaces keep the name and the count apart in the name of the button. */}
              <span className="map-tile-name">{t(`world.map.name.${id}`)}</span>{' '}
              <span className="map-tile-count">
                {t('world.setup.map.count', { all: WORLD_MAPS[id].length })}
              </span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
