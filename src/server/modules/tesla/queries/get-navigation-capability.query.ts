import { Injectable } from '@nestjs/common';
import {
  getSendItineraryCapability,
  type SendItineraryCapability,
} from '../helpers/send-itinerary-capability';

@Injectable()
export class GetNavigationCapabilityQuery {
  async execute(): Promise<SendItineraryCapability> {
    return getSendItineraryCapability();
  }
}
