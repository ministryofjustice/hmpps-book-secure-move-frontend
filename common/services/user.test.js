const Sentry = require('@sentry/node')
const axios = require('axios')
const proxyquire = require('proxyquire')

const encodeToken = data =>
  `test.${Buffer.from(JSON.stringify(data), 'utf8').toString('base64')}.test`

const configStub = {
  AUTH_PROVIDERS: {
    hmpps: {
      user_url: username => `http://test.com/user/${username}`,
      groups_url: 'http://test.com/',
      caseloads_url: 'http://test.com/users/me/caseloads',
    },
  },
}

const locationsStub = [{ id: 'test' }]
const supplierStub = {
  id: '3ef88a47-6f1f-5b9b-b2fc-c0fe42cb0c92',
  key: 'serco',
  name: 'Serco',
}
const notFoundStub = new Error('Not found')
notFoundStub.statusCode = 404
const errorStub = new Error('Error')
errorStub.statusCode = 500
const referenceDataStub = {
  getLocationsByNomisAgencyId: sinon.stub().resolves(locationsStub),
  getLocationsBySupplierId: sinon.stub().resolves(locationsStub),
  getSuppliers: sinon.stub().resolves([supplierStub]),
  getSupplierByKey: sinon.stub(),
}
referenceDataStub.getSupplierByKey
  .withArgs('serco')
  .resolves(supplierStub)
  .withArgs('404')
  .rejects(notFoundStub)
  .withArgs('error')
  .rejects(errorStub)

const mockFullNameResponse = { name: 'mr benn' }

const authGroups = [
  {
    groupCode: 'SERCO',
    groupName: 'Supplier Group',
  },
  {
    groupCode: 'PECS_TEST',
    groupName: 'Test Group',
  },
]

const mockUserCaseloads = {
  username: 'test',
  active: true,
  accountType: 'GENERAL',
  activeCaseload: { id: 'TEST', name: 'Test' },
  caseloads: [
    { id: 'TEST', name: 'Test' },
    { id: 'MDI', name: 'Moorland' },
  ],
}

const axiosInstanceStub = sinon.spy(axios.create())
const axiosStub = { create: () => axiosInstanceStub }
const { getLocations, getFullName, getSupplierId } = proxyquire('./user', {
  axios: axiosStub,
  './reference-data': function () {
    return referenceDataStub
  },
  '../../config': configStub,
})

describe('User service', function () {
  it('sets the retry-axios config to retry once', function () {
    expect(axiosInstanceStub.defaults.raxConfig.retry).to.eq(1)
  })

  describe('#getFullName()', function () {
    let result

    context('with valid bearer token', function () {
      context('User authenticated from HMPPS SSO', function () {
        const mockRoute = () => {
          nock('http://test.com')
            .get(/^\/user\/.*$/)
            .reply(200, JSON.stringify(mockFullNameResponse))
        }

        let getSpy
        beforeEach(async function () {
          getSpy = sinon.spy(axiosInstanceStub, 'get')

          const mockToken = '12345678910'

          mockRoute()
          result = await getFullName(mockToken)
        })

        it('requests the user’s details from HMPPS SSO', function () {
          expect(nock.isDone()).to.be.true
        })

        it('returns an object of user details', function () {
          expect(result).to.deep.equal(mockFullNameResponse.name)
        })

        it('does not cache "me"', async function () {
          mockRoute()
          await getFullName('12345678910')

          expect(getSpy.callCount).equal(2)
        })

        it('does not hit auth for Serco/GEOAmey', async function () {
          expect(await getFullName('12345678910', 'Serco')).equal('Serco')
          expect(await getFullName('12345678910', 'GEOAmey')).equal('GEOAmey')

          expect(getSpy.callCount).equal(1)
        })

        it('does cache other usernames', async function () {
          for (let i = 0; i < 10; i++) {
            mockRoute()
            await getFullName('12345678910', 'test')
          }

          expect(getSpy.callCount).equal(2)
        })
      })
    })
  })

  describe('#getSupplierId()', function () {
    let tokenData, result

    context('when supplier exists', function () {
      beforeEach(async function () {
        nock(configStub.AUTH_PROVIDERS.hmpps.groups_url)
          .get('/')
          .reply(200, JSON.stringify(authGroups))

        tokenData = { authorities: ['ROLE_PECS_SUPPLIER'] }

        result = await getSupplierId(encodeToken(tokenData))
      })

      it('requests the user’s groups from HMPPS SSO', function () {
        expect(nock.isDone()).to.be.true
      })

      it('calls reference with supplier key', function () {
        expect(referenceDataStub.getSupplierByKey).to.be.calledWithExactly(
          supplierStub.key
        )
      })

      it('returns an Array of location objects', function () {
        expect(result).to.deep.equal(supplierStub.id)
      })
    })

    context('when no supplier role', function () {
      beforeEach(async function () {
        nock(configStub.AUTH_PROVIDERS.hmpps.groups_url)
          .get('/')
          .reply(200, JSON.stringify(authGroups))

        tokenData = { authorities: ['ANOTHER_ROLE'] }

        result = await getSupplierId(encodeToken(tokenData))
      })

      it('should not request the user’s groups from HMPPS SSO', function () {
        expect(nock.isDone()).to.not.be.true
      })

      it('returns undefined', function () {
        expect(result).to.be.undefined
      })
    })

    context('when no authorities', function () {
      beforeEach(async function () {
        nock(configStub.AUTH_PROVIDERS.hmpps.groups_url).get('/').reply(200, [])

        tokenData = { authorities: ['ROLE_PECS_SUPPLIER'] }

        result = await getSupplierId(encodeToken(tokenData))
      })

      it('requests the user’s groups from HMPPS SSO', function () {
        expect(nock.isDone()).to.be.true
      })

      it('returns undefined', function () {
        expect(result).to.be.undefined
      })
    })

    context('when supplier does not exist', function () {
      beforeEach(async function () {
        nock(configStub.AUTH_PROVIDERS.hmpps.groups_url)
          .get('/')
          .reply(
            200,
            JSON.stringify([
              {
                groupCode: '404',
              },
            ])
          )

        tokenData = { authorities: ['ROLE_PECS_SUPPLIER'] }

        result = await getSupplierId(encodeToken(tokenData))
      })

      it('requests the user’s groups from HMPPS SSO', function () {
        expect(nock.isDone()).to.be.true
      })

      it('returns undefined', function () {
        expect(result).to.be.undefined
      })
    })

    context('when supplier call errors', function () {
      beforeEach(function () {
        nock(configStub.AUTH_PROVIDERS.hmpps.groups_url)
          .get('/')
          .reply(
            200,
            JSON.stringify([
              {
                groupCode: 'error',
              },
            ])
          )

        tokenData = { authorities: ['ROLE_PECS_SUPPLIER'] }
      })

      it('returns an error', function () {
        return expect(getSupplierId(encodeToken(tokenData))).to.be.rejectedWith(
          'Error'
        )
      })
    })
  })

  describe('#getLocations', function () {
    let tokenData, token, result

    context('with valid bearer token and no supplier information', function () {
      context('User authenticated from HMPPS SSO', function () {
        beforeEach(function () {
          tokenData = {
            user_name: 'test',
            auth_source: 'auth',
          }
        })

        context('with other roles', function () {
          beforeEach(async function () {
            nock(configStub.AUTH_PROVIDERS.hmpps.groups_url)
              .get('/')
              .reply(200, JSON.stringify(authGroups))

            result = await getLocations({}, encodeToken(tokenData), null, [])
          })

          it('requests the user’s groups from HMPPS SSO', function () {
            expect(nock.isDone()).to.be.true
          })

          it('returns an Array of location objects', function () {
            expect(result).to.deep.equal([{ id: 'test' }])
          })
        })
      })

      context('User authenticated from NOMIS', function () {
        beforeEach(async function () {
          tokenData = {
            user_name: 'test',
            auth_source: 'nomis',
          }

          token = encodeToken(tokenData)

          referenceDataStub.getLocationsByNomisAgencyId.resetHistory()
          nock('http://test.com')
            .get('/users/me/caseloads')
            .matchHeader('authorization', `Bearer ${token}`)
            .reply(200, JSON.stringify(mockUserCaseloads))

          result = await getLocations({}, token, null, [])
        })

        it('requests the user’s caseloads from the Manage Users API', function () {
          expect(nock.isDone()).to.be.true
        })

        it('looks up locations using all caseload IDs', function () {
          expect(
            referenceDataStub.getLocationsByNomisAgencyId
          ).to.be.calledOnceWithExactly(['TEST', 'MDI'])
        })

        it('returns an Array of location objects', function () {
          expect(result).to.deep.equal([{ id: 'test' }])
        })
      })

      context('User authenticated from NOMIS with no caseloads', function () {
        it('looks up an empty list of caseload IDs', async function () {
          const nomisToken = encodeToken({ auth_source: 'nomis' })
          referenceDataStub.getLocationsByNomisAgencyId.resetHistory()
          nock('http://test.com')
            .get('/users/me/caseloads')
            .reply(200, { ...mockUserCaseloads, activeCaseload: null, caseloads: [] })

          await getLocations({}, nomisToken, null, [])

          expect(
            referenceDataStub.getLocationsByNomisAgencyId
          ).to.be.calledOnceWithExactly([])
        })
      })

      context('when the NOMIS caseload request fails', function () {
        it('propagates the error without looking up locations', async function () {
          const nomisToken = encodeToken({ auth_source: 'nomis' })
          referenceDataStub.getLocationsByNomisAgencyId.resetHistory()
          nock('http://test.com').get('/users/me/caseloads').reply(403)

          await expect(getLocations({}, nomisToken, null, [])).to.be.rejected
          expect(referenceDataStub.getLocationsByNomisAgencyId).not.to.have.been
            .called
        })
      })

      context('User authentication source indeterminate', function () {
        beforeEach(async function () {
          sinon.stub(Sentry, 'captureException')

          tokenData = {
            user_name: 'test',
          }

          token = encodeToken(tokenData)

          result = await getLocations({}, token, null, [])
        })

        it('defaults to an empty list of locations', function () {
          expect(result).to.be.an('array').that.is.empty
        })

        it('should send a warning to Sentry', function () {
          expect(Sentry.captureException).to.have.been.calledOnceWith(
            sinon.match.instanceOf(Error),
            {
              tags: { authSource: undefined },
              level: 'warning',
            }
          )
        })
      })
    })

    context('with a supplier ID', function () {
      beforeEach(async function () {
        result = await getLocations({}, null, supplierStub.id, [])
      })

      it('looks up locations for the supplier', function () {
        expect(
          referenceDataStub.getLocationsBySupplierId
        ).to.be.calledWithExactly({}, supplierStub.id)
        expect(result).to.deep.equal(locationsStub)
      })
    })

    context('with a contract delivery manager permission', function () {
      beforeEach(async function () {
        result = await getLocations({}, null, null, [
          'locations:contract_delivery_manager',
        ])
      })

      it('looks up locations for the supplier', function () {
        expect(referenceDataStub.getSuppliers).to.be.calledOnce
        expect(
          referenceDataStub.getLocationsBySupplierId
        ).to.be.calledWithExactly({}, supplierStub.id)
        expect(result).to.deep.equal(locationsStub)
      })
    })
  })
})
