// Australia Post cubic weight for one carton measured in centimetres.
export function cubicKg(parcel, defaults = {}) {
  const sides = ['length_cm','width_cm','height_cm'].map(key => Number(parcel?.[key] ?? defaults?.[key]))
  if (!sides.every(side => Number.isFinite(side) && side > 0)) return null
  const kg = sides[0] * sides[1] * sides[2] / 4000
  return Number.isFinite(kg) && kg > 0 ? kg : null
}

export function cubicLabel(kg) {
  if (!(Number(kg) > 0)) return 'Dimensions missing'
  return Number(kg) < 0.001 ? '<0.001 kg' : Number(kg).toFixed(3) + ' kg'
}
