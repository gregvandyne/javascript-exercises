// The drawings for each item: the lab sample, in a 400×400 box centred on (200, 200), and
// one topping (what is shared out on it), centred on (0, 0).
import type { Component } from 'svelte'
import type { Item } from '../../lib/items'
import BeakerArt from './BeakerArt.svelte'
import BeakerTopping from './BeakerTopping.svelte'
import ColonyArt from './ColonyArt.svelte'
import ColonyTopping from './ColonyTopping.svelte'
import CrystalArt from './CrystalArt.svelte'
import CrystalTopping from './CrystalTopping.svelte'
import PetriArt from './PetriArt.svelte'
import PetriTopping from './PetriTopping.svelte'
import ScopeArt from './ScopeArt.svelte'
import ScopeTopping from './ScopeTopping.svelte'
import SeedsArt from './SeedsArt.svelte'
import SeedsTopping from './SeedsTopping.svelte'

/** `shine`: a kept group, drawn with brighter highlights. */
export type ArtProps = { shine?: boolean }
/** `rotation`: a random turn, 0–180°. `toward`: the direction of the item's centre, in degrees. */
export type ToppingProps = { rotation?: number; toward?: number }

export const ITEM_ART: Record<Item, Component<ArtProps>> = {
  petri: PetriArt,
  scope: ScopeArt,
  colony: ColonyArt,
  crystal: CrystalArt,
  beaker: BeakerArt,
  seeds: SeedsArt,
}

export const ITEM_TOPPING: Record<Item, Component<ToppingProps>> = {
  petri: PetriTopping,
  scope: ScopeTopping,
  colony: ColonyTopping,
  crystal: CrystalTopping,
  beaker: BeakerTopping,
  seeds: SeedsTopping,
}
