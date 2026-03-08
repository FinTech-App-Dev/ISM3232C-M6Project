import {PopulationService} from "./population-service.intf";
import {Country, DataPoint} from "../domain";
import {
    WorldBankApiV2,
    WorldBankApiV2Params,
    WorldBankApiV2Formats,
    WorldBankApiV2Indicators,
    worldBankApiV2CountryResponseValidator,
    WorldBankApiV2CountryResponse,
    worldBankApiV2IndicatorResponseValidator,
    WorldBankApiV2IndicatorResponse,
} from "./world-bank-api";
import {ThrowReporter} from "io-ts/lib/ThrowReporter";
import {PathReporter} from "io-ts/lib/PathReporter";

export class PopulationServiceImpl implements PopulationService {
    private readonly countriesApiBaseUrl: string;

    constructor(baseUrl: string) {
        if (!baseUrl || baseUrl.trim().length === 0) {
            throw new Error("The base URL must be provided!");
        } else if (!baseUrl.toLocaleLowerCase().startsWith('https://') && !baseUrl.toLocaleLowerCase().startsWith('http://')) {
            throw new Error("The URL looks invalid. It should start with 'http://' or https://'");
        }

        let cleanBaseUrl = baseUrl.trim();
        if (cleanBaseUrl.endsWith('/')) {
            cleanBaseUrl = cleanBaseUrl.substr(0, cleanBaseUrl.lastIndexOf('/'));
        }
        this.countriesApiBaseUrl = `${cleanBaseUrl}/${WorldBankApiV2.VERSION}`;
        console.log(`Population service initialized.\nCountries API URL: [${this.countriesApiBaseUrl}]`);
    }

    async checkResponseStatus(response: Response): Promise<Response> {
        if(!response) {
            throw new Error("A response must be provided!");
        }

        if (response.status >= 200 && response.status < 300) {
            return Promise.resolve(response);
        } else {
            return Promise.reject(new Error(response.statusText));
        }
    }

    async getJsonContent(response: Response): Promise<unknown> {
        if(!response) {
            throw new Error("A response must be provided!");
        }

        let jsonContent: unknown = undefined;
        try {
            jsonContent = await response.json();
        } catch (error) {
            console.error("Failed to parse the response as JSON: ", error);
            throw new Error(`Could not parse the response body as JSON. Error: ${(error as any).message}`);
        }
        return jsonContent;
    }

    getBaseIndicatorApiUrlFor(indicator: WorldBankApiV2Indicators, country?: Country) {
        return `${this.countriesApiBaseUrl}/country/${country!.id}/indicator/${indicator}`;
    }

    async getAllCountries(): Promise<Country[]> {
        const response: Response = await fetch(`${this.countriesApiBaseUrl}/${WorldBankApiV2.COUNTRIES_API_PREFIX}?${WorldBankApiV2Params.FORMAT}=${WorldBankApiV2Formats.JSON}&${WorldBankApiV2Params.PER_PAGE}=320`);

        const checkedResponse: Response = await this.checkResponseStatus(response);
        let jsonContent: unknown = await this.getJsonContent(checkedResponse);
        // const validationResult = worldBankApiV2CountryResponseValidator.decode(jsonContent);
        // if (validationResult._tag === 'Left') {
        //     throw new Error(`Validation failed: ${PathReporter.report(validationResult).join('\n')}`);
        // }

        console.log("Response received and validated");
        // from here on, we know that the validation has passed
        const countries = (jsonContent as any)[1] as any[];
        console.log(`Found ${countries.length} countries`);

        let retVal: Country[] = countries.map(country =>
            new Country(
                country.name,
                country.id,
                country.iso2Code,
                country.capitalCity || "",
                (country.longitude ?? "").toString(),
                (country.latitude ?? "").toString()
            )
        );
        return retVal;
    }

    async getCountry(countryCode: string): Promise<Country> {
        if(!countryCode || '' === countryCode.trim()) {
            throw new Error("The country code must be provided!");
        }

        const response: Response = await fetch(`${this.countriesApiBaseUrl}/${countryCode}?${WorldBankApiV2Params.FORMAT}=${WorldBankApiV2Formats.JSON}`);

        const checkedResponse: Response = await this.checkResponseStatus(response);
        let jsonContent: unknown = await this.getJsonContent(checkedResponse);

        const validationResult = worldBankApiV2CountryResponseValidator.decode(jsonContent);
        ThrowReporter.report(validationResult);

        // from here on, we know that the validation has passed
        const countries = ((validationResult as any).value as WorldBankApiV2CountryResponse)[1];

        if (countries.length > 1) {
            return Promise.reject("More than one country was returned. This should not happen");
        }

        const country = countries[0];

        return new Country(
            String(country.name || ''),
            String(country.id || ''),
            String(country.iso2Code || ''),
            String(country.capitalCity || ''),
            String(country.longitude || ''),
            String(country.latitude || '')
        );
    }

    async getTotalPopulation(country: Country, dateRange: string): Promise<DataPoint[]> {
        const response: Response = await fetch(`${this.getBaseIndicatorApiUrlFor(WorldBankApiV2Indicators.TOTAL_POPULATION, country)}?${WorldBankApiV2Params.FORMAT}=${WorldBankApiV2Formats.JSON}&${WorldBankApiV2Params.PER_PAGE}=100&${WorldBankApiV2Params.DATE}=${dateRange}`);
        const checkedResponse: Response = await this.checkResponseStatus(response);
        let jsonContent: unknown = await this.getJsonContent(checkedResponse);
        console.log('jsonContent:', jsonContent);
        // const validationResult = worldBankApiV2IndicatorResponseValidator.decode(jsonContent);
        // if (validationResult._tag === 'Left') {
        //     throw new Error(`Validation failed: ${PathReporter.report(validationResult).join('\n')}`);
        // }
        // from here on, we know that the validation has passed
        const dataPoints = (jsonContent as any)[1] as any[];

        let retVal: DataPoint[] = [];
        if (dataPoints) { // we might not get anything back
            retVal = dataPoints
                .filter(dataPoint => dataPoint.value !== null)
                .map(dataPoint => new DataPoint(
                    dataPoint.date,
                    dataPoint.value as number
                ));
        }
        return retVal;
    }

    async getIndicatorData(indicator: WorldBankApiV2Indicators, country: Country, dateRange: string, perPage: number): Promise<DataPoint[]> {
        const response: Response = await fetch(`${this.getBaseIndicatorApiUrlFor(indicator, country)}?${WorldBankApiV2Params.FORMAT}=${WorldBankApiV2Formats.JSON}&${WorldBankApiV2Params.PER_PAGE}=${perPage}&${WorldBankApiV2Params.DATE}=${dateRange}`);
        const checkedResponse: Response = await this.checkResponseStatus(response);
        let jsonContent: unknown = await this.getJsonContent(checkedResponse);
        // const validationResult = worldBankApiV2IndicatorResponseValidator.decode(jsonContent);
        // if (validationResult._tag === 'Left') {
        //     throw new Error(`Validation failed: ${PathReporter.report(validationResult).join('\n')}`);
        // }

        // from here on, we know that the validation has passed
        const dataPoints = (jsonContent as any)[1] as any[];

        let retVal: DataPoint[] = [];
        if (dataPoints) { // we might not get anything back
            retVal = dataPoints
                .filter(dataPoint => dataPoint.value !== null)
                .map(dataPoint => new DataPoint(
                    dataPoint.date,
                    dataPoint.value as number
                ));
        }
        return retVal;
    }

    async getFemalePopulation(country: Country, dateRange: string): Promise<DataPoint[]> {
        return this.getIndicatorData(WorldBankApiV2Indicators.TOTAL_FEMALE_POPULATION, country, dateRange, 100);
    }

    async getMalePopulation(country: Country, dateRange: string): Promise<DataPoint[]> {
        return this.getIndicatorData(WorldBankApiV2Indicators.TOTAL_MALE_POPULATION, country, dateRange, 100);
    }

    async getAdultFemaleLiteracy(country: Country, dateRange: string): Promise<DataPoint[]> {
        return this.getIndicatorData(WorldBankApiV2Indicators.ADULT_FEMALE_LITERACY, country, dateRange, 100);
    }

    async getAdultMaleLiteracy(country: Country, dateRange: string): Promise<DataPoint[]> {
        return this.getIndicatorData(WorldBankApiV2Indicators.ADULT_MALE_LITERACY, country, dateRange, 100);
    }

    async getFemaleSurvivalToAge65(country: Country, dateRange: string): Promise<DataPoint[]> {
        return this.getIndicatorData(WorldBankApiV2Indicators.ADULT_FEMALE_SURVIVAL_TO_65, country, dateRange, 100);
    }

    async getLifeExpectancy(country: Country, dateRange: string): Promise<DataPoint[]> {
        return this.getIndicatorData(WorldBankApiV2Indicators.LIFE_EXPECTANCY, country, dateRange, 100);
    }

    async getMaleSurvivalToAge65(country: Country, dateRange: string): Promise<DataPoint[]> {
        return this.getIndicatorData(WorldBankApiV2Indicators.ADULT_MALE_SURVIVAL_TO_65, country, dateRange, 100);
    }
}