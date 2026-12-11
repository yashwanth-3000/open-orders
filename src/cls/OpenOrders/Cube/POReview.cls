/// One fact per open purchase order line, with the decision of the purchase order review.
/// Rebuilt after every review run.
Class OpenOrders.Cube.POReview Extends %DeepSee.CubeDefinition [ DependsOn = (OpenOrders.Data.POLineReview, OpenOrders.Util.Lookup) ]
{

XData Cube [ XMLNamespace = "http://www.intersystems.com/deepsee" ]
{
<cube name="OpenOrdersPOReview" displayName="Purchase order review"
      sourceClass="OpenOrders.Data.POLineReview" countMeasureName="%COUNT" defaultListing="Lines">
  <dimension name="decision" displayName="Decision" type="data">
    <hierarchy name="H1">
      <level name="decision" displayName="Decision" sourceProperty="decision"/>
    </hierarchy>
  </dimension>
  <dimension name="supplier" displayName="Supplier" type="data">
    <hierarchy name="H1">
      <level name="name" displayName="Supplier"
             sourceExpression="##class(OpenOrders.Util.Lookup).SupplierName(%source.supplierId)"/>
    </hierarchy>
  </dimension>
  <dimension name="part" displayName="Part" type="data">
    <hierarchy name="H1">
      <level name="name" displayName="Part"
             sourceExpression="##class(OpenOrders.Util.Lookup).ProductName(%source.productId)"/>
    </hierarchy>
  </dimension>
  <dimension name="deliveryWeek" displayName="Requested delivery" sourceProperty="requestedDelivery" type="time">
    <hierarchy name="H1">
      <level name="week" displayName="Week" timeFunction="WeekYear"/>
    </hierarchy>
  </dimension>
  <measure name="openValue" displayName="Open value" sourceProperty="openValue" aggregate="SUM" type="number" scale="2"/>
  <measure name="unneededValue" displayName="Value not needed by 31 Jan" sourceProperty="unneededValue" aggregate="SUM" type="number" scale="2"/>
  <measure name="openUnits" displayName="Units still to come" sourceProperty="openQty" aggregate="SUM" type="number" scale="0"/>
  <listing name="Lines" fieldList="purchaseOrderId,purchaseOrderLineId,supplierId,productId,requestedDelivery,openQty,usedQty,decision,keepQty,switchProductId,switchQty"/>
</cube>
}

}
