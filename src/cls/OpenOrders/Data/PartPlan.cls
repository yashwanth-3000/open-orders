/// Projection of one part from the snapshot day to the end of the horizon (see OpenOrders.Buying.Projection).
Class OpenOrders.Data.PartPlan Extends %Persistent
{

Property productId As %String(MAXLEN = 50) [ Required ];

Property lowerThreshold As %Numeric;

Property upperThreshold As %Numeric;

Property onHand As %Numeric;

/// On-hand units in lots that can still ship today (expire more than 21 days out).
Property usableToday As %Numeric;

/// Units needed to the end of the horizon: basket demand times the bill of materials.
Property needed As %Numeric;

Property inboundInTransit As %Numeric;

/// Units still to come on open purchase order lines (not yet shipped by the supplier).
Property inboundOnOrder As %Numeric;

/// First day the part runs short, if it does.
Property firstShort As %Date;

Property shortUnits As %Numeric;

Property endStock As %Numeric;

/// Inbound units not used by the end of the horizon.
Property unusedInbound As %Numeric;

/// On-hand units that become unshippable before they are used.
Property wasteUnits As %Numeric;

Property unitCost As %Numeric(SCALE = 4);

Index ProductIdx On productId [ IdKey, Unique ];

/// Units short before approved substitutes are used.
Property shortBeforeSubstitutes As %Numeric;

/// Units of this part's shortage covered by approved substitutes.
Property substitutedUnits As %Numeric;

/// Units of this part used as a substitute for another, all from lots that would be written off.
Property givenAsSubstitute As %Numeric;

}
