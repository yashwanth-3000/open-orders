/// One fact per in-transit delivery due within the stored forecast: the dock humidity it will wait
/// in and whether that harms what it carries. Rebuilt after every weather refresh.
Class OpenOrders.Cube.InboundHumidity Extends %DeepSee.CubeDefinition [ DependsOn = (OpenOrders.Data.ArrivalRisk, OpenOrders.Util.Lookup) ]
{

XData Cube [ XMLNamespace = "http://www.intersystems.com/deepsee" ]
{
<cube name="OpenOrdersInboundHumidity" displayName="Deliveries and dock humidity"
      sourceClass="OpenOrders.Data.ArrivalRisk" countMeasureName="%COUNT" defaultListing="Deliveries">
  <dimension name="supplier" displayName="Supplier" type="data">
    <hierarchy name="H1">
      <level name="name" displayName="Supplier"
             sourceExpression="##class(OpenOrders.Util.Lookup).SupplierName(%source.supplierId)"/>
    </hierarchy>
  </dimension>
  <dimension name="riskState" displayName="Dock" type="data">
    <hierarchy name="H1">
      <level name="state" displayName="State"
             sourceExpression="$select(%source.partsAtRisk&gt;0:&quot;DampDock&quot;,1:&quot;Safe&quot;)"/>
    </hierarchy>
  </dimension>
  <dimension name="etaDay" displayName="Due" sourceProperty="eta" type="time">
    <hierarchy name="H1">
      <level name="day" displayName="Day" timeFunction="DayMonthYear"/>
    </hierarchy>
  </dimension>
  <measure name="peakHumidity" displayName="Dock humidity on arrival (max %)" sourceProperty="peakHumidity" aggregate="MAX" type="integer"/>
  <measure name="unitsAtRisk" displayName="Units above their limit" sourceProperty="unitsAtRisk" aggregate="SUM" type="number" scale="0"/>
  <listing name="Deliveries" fieldList="shipmentId,supplierId,eta,peakHumidity,parts,unitsAtRisk,safeFrom"/>
</cube>
}

}
