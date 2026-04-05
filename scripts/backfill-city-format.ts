import { PrismaClient } from '@prisma/client'
import {
  canonicalizeCityLabel,
  formatPatientCityLabel,
  parseAssignedCityValues,
} from '../src/lib/city-utils'

const prisma = new PrismaClient()

async function main() {
  const report = {
    usersUpdated: 0,
    usersNeedsReview: [] as Array<{ id: number; city: string | null; assignedCities: string | null }>,
    leadsUpdated: 0,
    leadsNeedsReview: [] as Array<{ id: number; patientCity: string }>,
    casesUpdated: 0,
    casesNeedsReview: [] as Array<{ id: number; city: string }>,
    patientsUpdated: 0,
    patientsNeedsReview: [] as Array<{ id: number; city: string; state: string }>,
  }

  const users = await prisma.user.findMany({
    select: {
      id: true,
      city: true,
      assignedCities: true,
    },
  })

  for (const user of users) {
    const cityOption = canonicalizeCityLabel(user.city)
    const normalizedAssignedCities = parseAssignedCityValues(user.assignedCities)
    const canNormalizeCity = !user.city || Boolean(cityOption)

    if (!canNormalizeCity) {
      report.usersNeedsReview.push(user)
      continue
    }

    const nextCity = cityOption?.label || null
    const nextAssigned = JSON.stringify(normalizedAssignedCities)

    if (nextCity !== user.city || nextAssigned !== (user.assignedCities || '[]')) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          city: nextCity,
          assignedCities: nextAssigned,
        },
      })
      report.usersUpdated += 1
    }
  }

  const leads = await prisma.leadRequest.findMany({
    select: {
      id: true,
      patientCity: true,
    },
  })

  for (const lead of leads) {
    const cityOption = canonicalizeCityLabel(lead.patientCity)
    if (!cityOption) {
      report.leadsNeedsReview.push(lead)
      continue
    }

    if (cityOption.label !== lead.patientCity) {
      await prisma.leadRequest.update({
        where: { id: lead.id },
        data: { patientCity: cityOption.label },
      })
      report.leadsUpdated += 1
    }
  }

  const cases = await prisma.evaluationCase.findMany({
    select: {
      id: true,
      city: true,
    },
  })

  for (const item of cases) {
    const cityOption = canonicalizeCityLabel(item.city)
    if (!cityOption) {
      report.casesNeedsReview.push(item)
      continue
    }

    if (cityOption.label !== item.city) {
      await prisma.evaluationCase.update({
        where: { id: item.id },
        data: { city: cityOption.label },
      })
      report.casesUpdated += 1
    }
  }

  const patients = await prisma.patient.findMany({
    select: {
      id: true,
      city: true,
      state: true,
    },
  })

  for (const patient of patients) {
    const cityOption = patient.city && patient.state
      ? canonicalizeCityLabel(formatPatientCityLabel(patient.city, patient.state))
      : canonicalizeCityLabel(patient.city, patient.state)

    if (!patient.city && !patient.state) continue

    if (!cityOption) {
      report.patientsNeedsReview.push(patient)
      continue
    }

    if (cityOption.cityName !== patient.city || cityOption.stateCode !== patient.state) {
      await prisma.patient.update({
        where: { id: patient.id },
        data: {
          city: cityOption.cityName,
          state: cityOption.stateCode,
        },
      })
      report.patientsUpdated += 1
    }
  }

  console.log(JSON.stringify(report, null, 2))
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
